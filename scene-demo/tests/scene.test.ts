import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { packRgba, type RgbaImage } from "ply2d";
import { decodePng } from "ply2d/importers/png";
import {
  BACKGROUND_COLOR,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  TREE_X,
  TREE_Y,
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

    const anchorX = Math.floor(LOGICAL_WIDTH / 2) + TREE_X;
    const anchorY = Math.round(Math.floor(LOGICAL_HEIGHT / 2) + TREE_Y * scene.camera.squash);
    const anchorOffsetX = sprite.width >> 1;
    const anchorOffsetY = sprite.height - 1;

    let opaqueChecked = 0;
    let transparentChecked = 0;
    for (let y = 0; y < sprite.height; y++) {
      for (let x = 0; x < sprite.width; x++) {
        const i = (y * sprite.width + x) * 4;
        const alpha = sprite.data[i + 3];
        const sx = anchorX + x - anchorOffsetX;
        const sy = anchorY + y - anchorOffsetY;
        expect(sx).toBeGreaterThanOrEqual(0);
        expect(sx).toBeLessThan(LOGICAL_WIDTH);
        expect(sy).toBeGreaterThanOrEqual(0);
        expect(sy).toBeLessThan(LOGICAL_HEIGHT);

        const stageColor = scene.stage.buf32[sy * LOGICAL_WIDTH + sx];
        if (alpha === 0) {
          expect(stageColor).toBe(BACKGROUND_COLOR);
          transparentChecked++;
        } else {
          expect(stageColor).toBe(
            packRgba(sprite.data[i], sprite.data[i + 1], sprite.data[i + 2], alpha),
          );
          opaqueChecked++;
        }
      }
    }
    expect(opaqueChecked).toBeGreaterThan(1000);
    expect(transparentChecked).toBeGreaterThan(0);

    const nonBackgroundPixels = scene.stage.buf32.filter((color) => color !== BACKGROUND_COLOR).length;
    expect(nonBackgroundPixels).toBe(opaqueChecked);
  });
});
