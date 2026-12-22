import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { RgbaImage } from "ply2d";
import { decodePng } from "ply2d/importers/png";
import { describe, expect, it } from "vitest";
import { createSpriteCache } from "../src/scene";
import { GROUND_FALLBACK_COLOR, LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../src/town/constants";
import { resolveTownPropSprite } from "../src/town/props";
import { createTownScene, renderTown } from "../src/town/scene";

/** 素材库根目录，测试读 stone-04 的单层与体素烘焙两版精灵。 */
const LIBRARY_DIR = fileURLToPath(new URL("../assets/library/", import.meta.url));

async function loadPng(id: string, file: string): Promise<RgbaImage> {
  return decodePng(new Uint8Array(await readFile(join(LIBRARY_DIR, id, file))));
}

describe("town prop sprite resolution", () => {
  it("uses the baked voxel sprite for a four-view prop with a bottom-centre anchor", async () => {
    const sprite = await loadPng("stone-04", "sprite.png");
    const voxel = await loadPng("stone-04", "voxel.png");

    const resolved = resolveTownPropSprite({ volumeSource: "four-view", sprite, voxel });

    expect(resolved.source).toBe("voxel");
    expect(resolved.image).toBe(voxel);
    expect(resolved.anchorX).toBe(voxel.width >> 1);
    expect(resolved.anchorY).toBe(voxel.height - 1);
  });

  it("uses the voxel sprite for a direct voxel prop as well", async () => {
    const sprite = await loadPng("stone-04", "sprite.png");
    const voxel = await loadPng("stone-04", "voxel.png");

    const resolved = resolveTownPropSprite({ volumeSource: "voxel", sprite, voxel });

    expect(resolved.source).toBe("voxel");
    expect(resolved.image).toBe(voxel);
  });

  it("falls back to the single-layer sprite without leaving a blank when the four views are missing", async () => {
    const sprite = await loadPng("stone-04", "sprite.png");
    // 标了 four-view 但体素烘焙图缺失：模拟四视图没加载到或没烘焙成功。
    const resolved = resolveTownPropSprite({ volumeSource: "four-view", sprite });

    expect(resolved.source).toBe("sprite");
    expect(resolved.image).toBe(sprite);
    expect(resolved.anchorX).toBe(sprite.width >> 1);
    expect(resolved.anchorY).toBe(sprite.height - 1);

    // 放进小镇场景实际合成一帧：该件应画出完整单层精灵，而不是留下空白。
    const scene = createTownScene();
    const [worldX, worldY] = scene.camera.unproject(
      LOGICAL_WIDTH / 2,
      LOGICAL_HEIGHT / 2,
      0,
      LOGICAL_WIDTH,
      LOGICAL_HEIGHT,
    );
    scene.add({
      id: "stone-fallback",
      cache: createSpriteCache(resolved.image, resolved),
      x: worldX,
      y: worldY,
      z: 0,
      shadow: false,
    });
    renderTown(scene);

    let drawnPixels = 0;
    for (const pixel of scene.stage.buf32) {
      if (pixel !== GROUND_FALLBACK_COLOR) drawnPixels++;
    }
    let opaquePixels = 0;
    for (let i = 3; i < sprite.data.length; i += 4) {
      if (sprite.data[i] !== 0) opaquePixels++;
    }
    expect(drawnPixels, "退回单层后道具区域不应留空白").toBe(opaquePixels);
  });
});
