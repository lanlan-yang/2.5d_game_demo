import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { packRgba, type RgbaImage } from "ply2d";
import { decodePng } from "ply2d/importers/png";
import {
  BACKGROUND_COLOR,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  WATER_FRAME_INTERVAL_MS,
  createPixelScene,
  setWaterFrame,
  type EnvironmentSprites,
} from "../src/scene";

const SKY_SPRITE_PATH = fileURLToPath(new URL("../assets/processed/sky/sky-01.png", import.meta.url));
const HILLS_SPRITE_PATH = fileURLToPath(new URL("../assets/processed/hills/hills-01.png", import.meta.url));
const GRASS_SPRITE_PATH = fileURLToPath(new URL("../assets/processed/grass/grass-01.png", import.meta.url));
const TREE_SPRITE_PATH = fileURLToPath(new URL("../assets/processed/tree/tree-01.png", import.meta.url));
const WATER_FRAME_PATHS = [
  fileURLToPath(new URL("../assets/processed/water/water-01.png", import.meta.url)),
  fileURLToPath(new URL("../assets/processed/water/water-02.png", import.meta.url)),
];

async function loadSprite(path: string): Promise<RgbaImage> {
  const bytes = new Uint8Array(await readFile(path));
  const decoded = await decodePng(bytes);
  return { width: decoded.width, height: decoded.height, data: new Uint8ClampedArray(decoded.data) };
}

async function loadTreeSprite(): Promise<RgbaImage> {
  return loadSprite(TREE_SPRITE_PATH);
}

async function loadWaterFrames(): Promise<RgbaImage[]> {
  return Promise.all(WATER_FRAME_PATHS.map(loadSprite));
}

async function loadEnvironment(): Promise<EnvironmentSprites> {
  const [sky, hills, grass] = await Promise.all([
    loadSprite(SKY_SPRITE_PATH),
    loadSprite(HILLS_SPRITE_PATH),
    loadSprite(GRASS_SPRITE_PATH),
  ]);
  return { sky, hills, grass };
}

/** 把一张精灵按屏幕左上角坐标叠到期望画面上，只覆盖非透明像素。 */
function compositeLayer(out: Uint32Array, sprite: RgbaImage, left: number, top: number): void {
  for (let y = 0; y < sprite.height; y++) {
    const screenY = top + y;
    if (screenY < 0 || screenY >= LOGICAL_HEIGHT) continue;
    for (let x = 0; x < sprite.width; x++) {
      const screenX = left + x;
      if (screenX < 0 || screenX >= LOGICAL_WIDTH) continue;
      const i = (y * sprite.width + x) * 4;
      const alpha = sprite.data[i + 3];
      if (alpha === 0) continue;
      out[screenY * LOGICAL_WIDTH + screenX] = packRgba(
        sprite.data[i],
        sprite.data[i + 1],
        sprite.data[i + 2],
        alpha,
      );
    }
  }
}

/** 按天空 → 远景山丘 → 草地 → 树 → 溪水的层次手工合成期望画面。 */
function expectedFrame(environment: EnvironmentSprites, tree: RgbaImage, waterFrame: RgbaImage): Uint32Array {
  const out = new Uint32Array(LOGICAL_WIDTH * LOGICAL_HEIGHT).fill(BACKGROUND_COLOR);
  compositeLayer(out, environment.sky, 0, 0);
  // 固定屏幕排版：山丘 top=35（底边行 90，下半段被草地遮住），草地 top=62（底边对齐画布底部 179）。
  compositeLayer(out, environment.hills, 0, 35);
  compositeLayer(out, environment.grass, 0, 62);
  // 树精灵 69×72 底边中心锚点落在 (104,120) → 左上角 (70,49)；溪水 180×76 锚点 (230,173) → 左上角 (140,98)。
  compositeLayer(out, tree, 70, 49);
  compositeLayer(out, waterFrame, 140, 98);
  return out;
}

describe("environment assets", () => {
  it("fits the 320x180 grid and keeps transparency where the silhouette needs it", async () => {
    const environment = await loadEnvironment();

    expect(environment.sky.width).toBe(LOGICAL_WIDTH);
    expect(environment.sky.height).toBe(LOGICAL_HEIGHT);
    for (let i = 3; i < environment.sky.data.length; i += 4) {
      expect(environment.sky.data[i]).toBe(255);
    }

    for (const sprite of [environment.hills, environment.grass]) {
      expect(sprite.width).toBe(LOGICAL_WIDTH);
      expect(sprite.height).toBeLessThan(LOGICAL_HEIGHT);
      let transparent = 0;
      let opaque = 0;
      const colors = new Set<number>();
      for (let i = 0; i < sprite.data.length; i += 4) {
        if (sprite.data[i + 3] === 0) {
          transparent++;
        } else {
          opaque++;
          colors.add((sprite.data[i] << 16) | (sprite.data[i + 1] << 8) | sprite.data[i + 2]);
        }
      }
      expect(transparent).toBeGreaterThan(0);
      expect(opaque).toBeGreaterThan(0);
      expect(colors.size).toBeLessThanOrEqual(32);
    }
    expect(environment.hills.height).toBe(56);
    expect(environment.grass.height).toBe(118);
  });
});

describe("pixel scene composition", () => {
  it("stacks sky, hills and grass behind the tree and water on the 320x180 logical stage", async () => {
    const environment = await loadEnvironment();
    const tree = await loadTreeSprite();
    const [waterFrame0, waterFrame1] = await loadWaterFrames();
    const scene = createPixelScene(tree, [waterFrame0, waterFrame1], environment);
    setWaterFrame(scene, 0);
    scene.render();

    expect(scene.stage.aw).toBe(320);
    expect(scene.stage.ah).toBe(180);

    const expected = expectedFrame(environment, tree, waterFrame0);
    expect(Array.from(scene.stage.buf32)).toEqual(Array.from(expected));
  });

  it("alternates two aligned water frames so only the stream region changes", async () => {
    const environment = await loadEnvironment();
    const tree = await loadTreeSprite();
    const [waterFrame0, waterFrame1] = await loadWaterFrames();
    expect(waterFrame0.width).toBe(waterFrame1.width);
    expect(waterFrame0.height).toBe(waterFrame1.height);

    const scene = createPixelScene(tree, [waterFrame0, waterFrame1], environment);
    expect(scene.get("water-01")?.visible).toBe(true);
    expect(scene.get("water-02")?.visible).toBe(false);

    setWaterFrame(scene, 0);
    scene.render();
    const snap0 = new Uint32Array(scene.stage.buf32);

    setWaterFrame(scene, 1);
    expect(scene.get("water-01")?.visible).toBe(false);
    expect(scene.get("water-02")?.visible).toBe(true);
    scene.render();
    const snap1 = new Uint32Array(scene.stage.buf32);

    // 溪水精灵按 1:1 逻辑像素落在 (140, 98)，两帧都要逐像素对齐到同一位置。
    const originX = 140;
    const originY = 98;
    for (const [frame, snap] of [
      [waterFrame0, snap0],
      [waterFrame1, snap1],
    ] as const) {
      for (let y = 0; y < frame.height; y++) {
        for (let x = 0; x < frame.width; x++) {
          const i = (y * frame.width + x) * 4;
          if (frame.data[i + 3] === 0) continue;
          const expected = packRgba(frame.data[i], frame.data[i + 1], frame.data[i + 2], frame.data[i + 3]);
          expect(snap[(originY + y) * LOGICAL_WIDTH + originX + x]).toBe(expected);
        }
      }
    }

    let changed = 0;
    for (let y = 0; y < LOGICAL_HEIGHT; y++) {
      for (let x = 0; x < LOGICAL_WIDTH; x++) {
        if (snap0[y * LOGICAL_WIDTH + x] === snap1[y * LOGICAL_WIDTH + x]) continue;
        changed++;
        const insideWater =
          x >= originX && x < originX + waterFrame0.width && y >= originY && y < originY + waterFrame0.height;
        expect(insideWater).toBe(true);
      }
    }
    expect(changed).toBeGreaterThan(500);
  });

  it("keeps the water frame interval within 2 to 4 fps", () => {
    const fps = 1000 / WATER_FRAME_INTERVAL_MS;
    expect(fps).toBeGreaterThanOrEqual(2);
    expect(fps).toBeLessThanOrEqual(4);
  });
});
