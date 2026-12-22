import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { packRgba, type RgbaImage } from "ply2d";
import { decodePng } from "ply2d/importers/png";
import {
  BACKGROUND_COLOR,
  HILLS_BOTTOM_Y,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  SCENE_SQUASH,
  TREE_X,
  TREE_Y,
  WATER_FRAME_INTERVAL_MS,
  WATER_X,
  WATER_Y,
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

/** 底边中心锚点精灵在屏幕上的左上角位置，与 createPixelScene 的坐标换算保持一致。 */
function bottomCenterTopLeft(sprite: RgbaImage, worldX: number, worldY: number): { left: number; top: number } {
  const anchorX = sprite.width >> 1;
  const anchorY = sprite.height - 1;
  const centerX = Math.round(LOGICAL_WIDTH / 2 + worldX);
  const centerY = Math.round(LOGICAL_HEIGHT / 2 + worldY * SCENE_SQUASH);
  return { left: centerX - anchorX, top: centerY - anchorY };
}

/** 按天空 → 远景山丘 → 草地 → 树 → 溪水的层次手工合成期望画面。 */
function expectedFrame(environment: EnvironmentSprites, tree: RgbaImage, waterFrame: RgbaImage): Uint32Array {
  const out = new Uint32Array(LOGICAL_WIDTH * LOGICAL_HEIGHT).fill(BACKGROUND_COLOR);
  compositeLayer(out, environment.sky, 0, 0);
  compositeLayer(out, environment.hills, 0, HILLS_BOTTOM_Y - environment.hills.height + 1);
  compositeLayer(out, environment.grass, 0, LOGICAL_HEIGHT - environment.grass.height);
  const treePos = bottomCenterTopLeft(tree, TREE_X, TREE_Y);
  compositeLayer(out, tree, treePos.left, treePos.top);
  const waterPos = bottomCenterTopLeft(waterFrame, WATER_X, WATER_Y);
  compositeLayer(out, waterFrame, waterPos.left, waterPos.top);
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
    expect(scene.list().map((entity) => entity.id)).toEqual([
      "sky-01",
      "hills-01",
      "grass-01",
      "tree-01",
      "water-01",
      "water-02",
    ]);

    // 深度（世界 y）从小到大：天空最远，其次山丘、草地、树、溪水；溪水两帧同深度。
    const depths = scene.list().map((entity) => entity.y);
    for (let i = 1; i < depths.length; i++) {
      expect(depths[i]).toBeGreaterThanOrEqual(depths[i - 1]);
    }
    expect(depths[0]).toBeLessThan(depths[1]);
    expect(depths[1]).toBeLessThan(depths[2]);
    expect(depths[2]).toBeLessThan(depths[3]);
    expect(depths[3]).toBeLessThan(depths[4]);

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
