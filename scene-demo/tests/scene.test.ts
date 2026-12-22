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
} from "../src/scene";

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

describe("pixel scene composition", () => {
  it("renders the processed transparent tree sprite on the 320x180 logical stage", async () => {
    const sprite = await loadTreeSprite();
    const scene = createPixelScene(sprite);
    scene.render();

    expect(scene.stage.aw).toBe(320);
    expect(scene.stage.ah).toBe(180);
    expect(scene.get("placeholder")).toBeUndefined();
    expect(scene.get("tree-01")).toBeDefined();

    let x0 = LOGICAL_WIDTH;
    let y0 = LOGICAL_HEIGHT;
    let x1 = -1;
    let y1 = -1;
    let nonBackground = 0;
    for (let y = 0; y < LOGICAL_HEIGHT; y++) {
      for (let x = 0; x < LOGICAL_WIDTH; x++) {
        if (scene.stage.buf32[y * LOGICAL_WIDTH + x] === BACKGROUND_COLOR) continue;
        nonBackground++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }

    // 画布上的非背景区域应与处理后的透明精灵同尺寸，并逐像素落在 1:1 逻辑像素网格上。
    expect(x1 - x0 + 1).toBe(sprite.width);
    expect(y1 - y0 + 1).toBe(sprite.height);

    let opaqueCount = 0;
    for (let y = 0; y < sprite.height; y++) {
      for (let x = 0; x < sprite.width; x++) {
        const i = (y * sprite.width + x) * 4;
        const alpha = sprite.data[i + 3];
        const stageColor = scene.stage.buf32[(y0 + y) * LOGICAL_WIDTH + x0 + x];
        if (alpha === 0) {
          expect(stageColor).toBe(BACKGROUND_COLOR);
        } else {
          expect(stageColor).toBe(
            packRgba(sprite.data[i], sprite.data[i + 1], sprite.data[i + 2], alpha),
          );
          opaqueCount++;
        }
      }
    }
    expect(nonBackground).toBe(opaqueCount);
    expect(opaqueCount).toBeGreaterThan(1000);
  });

  it("alternates two aligned water frames so only the stream region changes", async () => {
    const tree = await loadTreeSprite();
    const [waterFrame0, waterFrame1] = await loadWaterFrames();
    expect(waterFrame0.width).toBe(waterFrame1.width);
    expect(waterFrame0.height).toBe(waterFrame1.height);

    const scene = createPixelScene(tree, [waterFrame0, waterFrame1]);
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
