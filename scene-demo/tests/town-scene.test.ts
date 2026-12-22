import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { RgbaImage } from "ply2d";
import { decodePng } from "ply2d/importers/png";
import { beforeAll, describe, expect, it } from "vitest";
import { cameraBoundsForMap } from "../src/town/camera";
import {
  BACKGROUND_COLOR,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAP_HEIGHT,
  MAP_WIDTH,
  TOWN_SQUASH,
} from "../src/town/constants";
import { GROUND_MAX_COLORS } from "../src/town/ground-bake";
import { TOWN_INITIAL_CAMERA } from "../src/town/layout";
import { createTownScene, renderTown } from "../src/town/scene";

/** 04 票烘焙出来的地面底图第一帧，小镇场景的画面底子。 */
const GROUND_PATH = fileURLToPath(
  new URL("../assets/library/ground-01/ground-0.png", import.meta.url),
);

let ground: RgbaImage;

beforeAll(async () => {
  ground = await decodePng(new Uint8Array(await readFile(GROUND_PATH)));
});

/** 统计一帧里不该出现的像素：兜底底色和透明像素。 */
function countBrokenPixels(pixels: Uint32Array): { fallback: number; transparent: number } {
  let fallback = 0;
  let transparent = 0;
  for (const color of pixels) {
    if (color === BACKGROUND_COLOR) fallback++;
    if (color >>> 24 === 0) transparent++;
  }
  return { fallback, transparent };
}

describe("town scene ground", () => {
  it("creates a 320x180 canvas with squash 0.97 and a camera starting on the east-bank main street", () => {
    const scene = createTownScene();

    expect(scene.stage.aw).toBe(LOGICAL_WIDTH);
    expect(scene.stage.ah).toBe(LOGICAL_HEIGHT);
    expect(scene.camera.squash).toBeCloseTo(TOWN_SQUASH, 10);
    expect(scene.camera.x).toBe(TOWN_INITIAL_CAMERA.x);
    expect(scene.camera.y).toBe(TOWN_INITIAL_CAMERA.y);
    expect(scene.camera.bounds).toEqual(cameraBoundsForMap());
  });

  it("covers the whole canvas with the baked ground at the centre and every map corner", () => {
    const scene = createTownScene();
    const bounds = scene.camera.bounds;
    if (!bounds) throw new Error("小镇场景必须带相机边界");

    const positions: Array<[number, number]> = [
      [MAP_WIDTH / 2, MAP_HEIGHT / 2],
      [bounds.minX, bounds.minY],
      [bounds.maxX, bounds.minY],
      [bounds.minX, bounds.maxY],
      [bounds.maxX, bounds.maxY],
    ];
    for (const [x, y] of positions) {
      scene.camera.snap(x, y);
      renderTown(scene, ground);
      const broken = countBrokenPixels(scene.stage.buf32);
      expect(broken.fallback, `相机在 ${x},${y} 时露出了兜底底色`).toBe(0);
      expect(broken.transparent, `相机在 ${x},${y} 时出现透明像素`).toBe(0);
    }
  });

  it("shows at most the baked ground's colour cap and never the fallback colour", () => {
    const scene = createTownScene();
    renderTown(scene, ground);

    const colors = new Set<number>();
    for (const color of scene.stage.buf32) colors.add(color);
    expect(colors.size).toBeLessThanOrEqual(GROUND_MAX_COLORS);
    expect(countBrokenPixels(scene.stage.buf32).fallback).toBe(0);
  });

  it("keeps sub-pixel camera moves identical, so panning never jitters between half pixels", () => {
    const scene = createTownScene();
    scene.camera.x = 512.2;
    scene.camera.y = 288.2;
    renderTown(scene, ground);
    const firstFrame = Array.from(scene.stage.buf32);

    // 横向 0.5、纵向 0.3 的亚像素移动都跨不过整像素边界，画面必须逐像素一致。
    scene.camera.x = 512.7;
    scene.camera.y = 288.5;
    renderTown(scene, ground);
    expect(Array.from(scene.stage.buf32)).toEqual(firstFrame);

    // 真正跨过一整像素后画面才允许变化。
    scene.camera.x = 513.2;
    renderTown(scene, ground);
    expect(Array.from(scene.stage.buf32)).not.toEqual(firstFrame);
  });
});
