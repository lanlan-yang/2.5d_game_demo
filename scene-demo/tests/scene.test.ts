import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { packRgba, type RgbaImage } from "ply2d";
import { decodePng } from "ply2d/importers/png";
import {
  BACKGROUND_COLOR,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  createPixelScene,
} from "../src/scene";

const TREE_SPRITE_PATH = fileURLToPath(new URL("../assets/processed/tree/tree-01.png", import.meta.url));

async function loadTreeSprite(): Promise<RgbaImage> {
  const bytes = new Uint8Array(await readFile(TREE_SPRITE_PATH));
  const decoded = await decodePng(bytes);
  return { width: decoded.width, height: decoded.height, data: new Uint8ClampedArray(decoded.data) };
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
});
