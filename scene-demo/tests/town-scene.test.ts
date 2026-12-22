import { describe, expect, it } from "vitest";
import { cameraBoundsForMap } from "../src/town/camera";
import {
  BACKGROUND_COLOR,
  GROUND_BASE_COLOR,
  GROUND_EDGE_COLOR,
  GROUND_TILE_LINE_COLOR,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAP_HEIGHT,
  MAP_WIDTH,
  TOWN_SQUASH,
} from "../src/town/constants";
import { createTownScene, renderTown } from "../src/town/scene";

/** 画布上除了地面底色、瓦片线、地图边界，不应该出现别的颜色。 */
const GROUND_COLORS = new Set([GROUND_BASE_COLOR, GROUND_TILE_LINE_COLOR, GROUND_EDGE_COLOR]);

describe("town scene skeleton", () => {
  it("creates a 320x180 canvas with squash 0.97 and a camera centred in the map", () => {
    const scene = createTownScene();

    expect(scene.stage.aw).toBe(LOGICAL_WIDTH);
    expect(scene.stage.ah).toBe(LOGICAL_HEIGHT);
    expect(scene.camera.squash).toBeCloseTo(TOWN_SQUASH, 10);
    expect(scene.camera.x).toBe(MAP_WIDTH / 2);
    expect(scene.camera.y).toBe(MAP_HEIGHT / 2);
    expect(scene.camera.bounds).toEqual(cameraBoundsForMap());
  });

  it("fills the whole canvas with placeholder ground and never shows the fallback colour", () => {
    const scene = createTownScene();
    renderTown(scene);

    const pixels = scene.stage.buf32;
    let fallback = 0;
    let transparent = 0;
    let base = 0;
    const colors = new Set<number>();
    for (const color of pixels) {
      colors.add(color);
      if (color === BACKGROUND_COLOR) fallback++;
      if (color >>> 24 === 0) transparent++;
      if (color === GROUND_BASE_COLOR) base++;
    }

    expect(fallback, "兜底底色不出现").toBe(0);
    expect(transparent, "没有透明像素").toBe(0);
    // 草地底色占绝大多数，剩下一小部分留给瓦片网格线与地图边界。
    expect(base / (LOGICAL_WIDTH * LOGICAL_HEIGHT)).toBeGreaterThan(0.8);
    expect(colors.size).toBeLessThanOrEqual(3);
    for (const color of colors) {
      expect(GROUND_COLORS.has(color), `地面占位只应有底色、瓦片线与边界色：${color}`).toBe(true);
    }
  });

  it("draws the map edge along every canvas border when the camera is clamped to a corner", () => {
    const scene = createTownScene();
    const bounds = scene.camera.bounds;
    if (!bounds) throw new Error("小镇场景必须带相机边界");

    const row = (y: number): number[] =>
      Array.from(scene.stage.buf32.subarray(y * LOGICAL_WIDTH, (y + 1) * LOGICAL_WIDTH));
    const column = (x: number): number[] =>
      Array.from({ length: LOGICAL_HEIGHT }, (_, y) => scene.stage.buf32[y * LOGICAL_WIDTH + x]);
    const allEdge = (pixels: number[]): boolean => pixels.every((color) => color === GROUND_EDGE_COLOR);

    // 左上极端：最左列与最上行贴住地图左上边界。
    scene.camera.snap(bounds.minX, bounds.minY);
    renderTown(scene);
    expect(allEdge(column(0)), "最左列是地图边界").toBe(true);
    expect(allEdge(row(0)), "最上行是地图边界").toBe(true);

    // 右下极端：最右列与最下行贴住地图右下边界。
    scene.camera.snap(bounds.maxX, bounds.maxY);
    renderTown(scene);
    expect(allEdge(column(LOGICAL_WIDTH - 1)), "最右列是地图边界").toBe(true);
    expect(allEdge(row(LOGICAL_HEIGHT - 1)), "最下行是地图边界").toBe(true);
  });

  it("keeps sub-pixel camera moves identical, so panning never jitters between half pixels", () => {
    const scene = createTownScene();
    scene.camera.x = 512.2;
    scene.camera.y = 288.2;
    renderTown(scene);
    const firstFrame = Array.from(scene.stage.buf32);

    // 横向 0.5、纵向 0.3 的亚像素移动都跨不过整像素边界，画面必须逐像素一致。
    scene.camera.x = 512.7;
    scene.camera.y = 288.5;
    renderTown(scene);
    expect(Array.from(scene.stage.buf32)).toEqual(firstFrame);

    // 真正跨过一整像素后画面才允许变化。
    scene.camera.x = 513.2;
    renderTown(scene);
    expect(Array.from(scene.stage.buf32)).not.toEqual(firstFrame);
  });
});
