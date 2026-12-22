import { access, readFile } from "node:fs/promises";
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
  type SceneSprites,
} from "../src/scene";

const SPRITE_PATHS = {
  sky: "../assets/processed/sky/sky-01.png",
  hills: "../assets/processed/hills/hills-01.png",
  grass: "../assets/processed/grass/grass-01.png",
  tree1: "../assets/processed/tree/tree-01.png",
  tree2: "../assets/processed/tree/tree-02.png",
  tree3: "../assets/processed/tree/tree-03.png",
  bush: "../assets/processed/bush/bush-01.png",
  clump1: "../assets/processed/clump/clump-01.png",
  clump2: "../assets/processed/clump/clump-02.png",
  clump3: "../assets/processed/clump/clump-03.png",
  stone1: "../assets/processed/stone/stone-01.png",
  stone2: "../assets/processed/stone/stone-02.png",
  water1: "../assets/processed/water/water-01.png",
  water2: "../assets/processed/water/water-02.png",
} as const;

const MANIFEST_PATH = fileURLToPath(new URL("../assets/manifest.json", import.meta.url));

async function loadSprite(path: string): Promise<RgbaImage> {
  const bytes = new Uint8Array(await readFile(path));
  const decoded = await decodePng(bytes);
  return { width: decoded.width, height: decoded.height, data: new Uint8ClampedArray(decoded.data) };
}

async function loadSpriteFrom(relativePath: string): Promise<RgbaImage> {
  return loadSprite(fileURLToPath(new URL(relativePath, import.meta.url)));
}

async function loadSceneSprites(): Promise<SceneSprites> {
  const [
    sky,
    hills,
    grass,
    tree1,
    tree2,
    tree3,
    bush,
    clump1,
    clump2,
    clump3,
    stone1,
    stone2,
    water1,
    water2,
  ] = await Promise.all([
    loadSpriteFrom(SPRITE_PATHS.sky),
    loadSpriteFrom(SPRITE_PATHS.hills),
    loadSpriteFrom(SPRITE_PATHS.grass),
    loadSpriteFrom(SPRITE_PATHS.tree1),
    loadSpriteFrom(SPRITE_PATHS.tree2),
    loadSpriteFrom(SPRITE_PATHS.tree3),
    loadSpriteFrom(SPRITE_PATHS.bush),
    loadSpriteFrom(SPRITE_PATHS.clump1),
    loadSpriteFrom(SPRITE_PATHS.clump2),
    loadSpriteFrom(SPRITE_PATHS.clump3),
    loadSpriteFrom(SPRITE_PATHS.stone1),
    loadSpriteFrom(SPRITE_PATHS.stone2),
    loadSpriteFrom(SPRITE_PATHS.water1),
    loadSpriteFrom(SPRITE_PATHS.water2),
  ]);
  return {
    sky,
    hills,
    grass,
    trees: [tree1, tree2, tree3],
    bush,
    clumps: [clump1, clump2, clump3],
    stones: [stone1, stone2],
    waterFrames: [water1, water2],
  };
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

/**
 * 按天空 → 远景山丘 → 草地 → 溪水 → 花草 → 灌木 → 树 → 前景石头的层次手工合成期望画面。
 * 屏幕坐标全部写成固定值，不复用场景代码里的摆位公式。
 */
function expectedFrame(sprites: SceneSprites, waterFrame: RgbaImage): Uint32Array {
  const out = new Uint32Array(LOGICAL_WIDTH * LOGICAL_HEIGHT).fill(BACKGROUND_COLOR);
  compositeLayer(out, sprites.sky, 0, 0);
  compositeLayer(out, sprites.hills, 0, 35);
  compositeLayer(out, sprites.grass, 0, 62);
  compositeLayer(out, waterFrame, 130, 61);
  // 花草丛（按底边从高到低绘制）：clump-03 → clump-01 → clump-02。
  compositeLayer(out, sprites.clumps[2], 208, 126);
  compositeLayer(out, sprites.clumps[0], 34, 126);
  compositeLayer(out, sprites.clumps[1], 176, 123);
  compositeLayer(out, sprites.bush, 150, 125);
  compositeLayer(out, sprites.trees[0], 70, 77);
  compositeLayer(out, sprites.trees[1], 246, 115);
  compositeLayer(out, sprites.trees[2], 292, 113);
  compositeLayer(out, sprites.stones[0], 42, 157);
  compositeLayer(out, sprites.stones[1], 198, 163);
  return out;
}

describe("processed single sprites", () => {
  it("fit the 320x180 grid, keep transparency and stay within the 32-color palette", async () => {
    const sprites = await loadSceneSprites();
    const expectedSizes: Array<[string, RgbaImage, number, number]> = [
      ["sky-01", sprites.sky, 320, 180],
      ["hills-01", sprites.hills, 320, 56],
      ["grass-01", sprites.grass, 320, 118],
      ["water-01", sprites.waterFrames[0], 180, 76],
      ["water-02", sprites.waterFrames[1], 180, 76],
      ["tree-01", sprites.trees[0], 69, 72],
      ["tree-02", sprites.trees[1], 44, 52],
      ["tree-03", sprites.trees[2], 28, 56],
      ["bush-01", sprites.bush, 32, 23],
      ["clump-01", sprites.clumps[0], 28, 17],
      ["clump-02", sprites.clumps[1], 28, 22],
      ["clump-03", sprites.clumps[2], 28, 15],
      ["stone-01", sprites.stones[0], 28, 18],
      ["stone-02", sprites.stones[1], 32, 16],
    ];

    for (const [id, sprite, width, height] of expectedSizes) {
      expect(sprite.width, `${id} 宽度`).toBe(width);
      expect(sprite.height, `${id} 高度`).toBe(height);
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
      expect(opaque, `${id} 非透明像素`).toBeGreaterThan(0);
      expect(colors.size, `${id} 颜色数`).toBeLessThanOrEqual(32);
      if (id === "sky-01") {
        expect(transparent).toBe(0);
      } else {
        expect(transparent, `${id} 透明通道`).toBeGreaterThan(0);
      }
    }
  });
});

describe("manifest completeness", () => {
  it("records prompt, model, size and files for every asset", async () => {
    const manifest = JSON.parse(await readFile(MANIFEST_PATH, "utf8")) as {
      assets: Array<{
        id: string;
        file: string;
        processedFile?: string;
        prompt?: string;
        model?: string;
        size?: string;
      }>;
    };
    const ids = manifest.assets.map((asset) => asset.id);
    for (const required of [
      "key-art-01",
      "sky-01",
      "hills-01",
      "grass-01",
      "water-01",
      "water-02",
      "tree-01",
      "tree-02",
      "tree-03",
      "bush-01",
      "clump-01",
      "clump-02",
      "clump-03",
      "stone-01",
      "stone-02",
    ]) {
      expect(ids, `manifest 缺少 ${required}`).toContain(required);
    }
    for (const asset of manifest.assets) {
      expect(asset.prompt, `${asset.id} prompt`).toBeTruthy();
      expect(asset.model, `${asset.id} model`).toBeTruthy();
      expect(asset.size, `${asset.id} size`).toBeTruthy();
      await expect(access(new URL(`../assets/${asset.file}`, import.meta.url))).resolves.toBeUndefined();
      if (asset.processedFile) {
        await expect(access(new URL(`../assets/${asset.processedFile}`, import.meta.url))).resolves.toBeUndefined();
      }
    }
  });
});

describe("pixel scene composition", () => {
  it("renders the complete static scene with the full occlusion order on the 320x180 stage", async () => {
    const sprites = await loadSceneSprites();
    const scene = createPixelScene(sprites);
    setWaterFrame(scene, 0);
    scene.render();

    expect(scene.stage.aw).toBe(320);
    expect(scene.stage.ah).toBe(180);

    const expected = expectedFrame(sprites, sprites.waterFrames[0]);
    expect(Array.from(scene.stage.buf32)).toEqual(Array.from(expected));
  });

  it("alternates two aligned water frames so only the stream region changes", async () => {
    const sprites = await loadSceneSprites();
    const [waterFrame0, waterFrame1] = sprites.waterFrames;
    expect(waterFrame0.width).toBe(waterFrame1.width);
    expect(waterFrame0.height).toBe(waterFrame1.height);

    const scene = createPixelScene(sprites);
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

    // 两帧都要逐像素对齐到同一位置，只有溪水区域随帧变化。
    expect(Array.from(snap0)).toEqual(Array.from(expectedFrame(sprites, waterFrame0)));
    expect(Array.from(snap1)).toEqual(Array.from(expectedFrame(sprites, waterFrame1)));

    // 溪水精灵底边中心锚点落在 (220,136)，180×76 的左上角即 (130,61)。
    const originX = 130;
    const originY = 61;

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
