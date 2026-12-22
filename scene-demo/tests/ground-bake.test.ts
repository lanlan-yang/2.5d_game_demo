import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { RgbaImage } from "ply2d";
import { decodePng } from "ply2d/importers/png";
import { beforeAll, describe, expect, it } from "vitest";
import { MAP_HEIGHT, MAP_WIDTH, TILE_SIZE } from "../src/town/constants";
import {
  GROUND_MAX_COLORS,
  GROUND_TILE_SIZE,
  bakeGround,
  countOpaqueColors,
  makeSeamlessTile,
} from "../src/town/ground-bake";
import {
  BRIDGE,
  BRIDGE_APPROACH,
  MAIN_STREET,
  MAPLE_TRAIL,
  PLAZA,
  STREAM,
  distanceToPolyline,
  streamCenterXAt,
} from "../src/town/ground-layout";

const LIBRARY_DIR = fileURLToPath(new URL("../assets/library/ground-01/", import.meta.url));

async function loadPng(name: string): Promise<RgbaImage> {
  return decodePng(new Uint8Array(await readFile(`${LIBRARY_DIR}${name}`)));
}

/** 两个像素的 RGB 差之和，用来比较相邻列/行的跳变。 */
function pixelDelta(image: RgbaImage, a: number, b: number): number {
  return (
    Math.abs(image.data[a] - image.data[b]) +
    Math.abs(image.data[a + 1] - image.data[b + 1]) +
    Math.abs(image.data[a + 2] - image.data[b + 2])
  );
}

/** 索引某个像素的起始字节。 */
function indexOf(image: RgbaImage, x: number, y: number): number {
  return (y * image.width + x) * 4;
}

/**
 * 雪花噪点占比：亮度偏离 3×3 中值超过 `threshold` 的像素比例，指标沿用 spec 里
 * `pixel-scene` 10 号票的诊断（超过 16 记为噪点）。草地应远低于原始 AI 样张。
 */
function noiseRatio(image: RgbaImage, threshold = 16): number {
  const luminance = new Uint8Array(image.width * image.height);
  for (let i = 0, pixel = 0; i < image.data.length; i += 4, pixel++) {
    luminance[pixel] =
      (image.data[i] * 299 + image.data[i + 1] * 587 + image.data[i + 2] * 114) / 1000;
  }
  const window: number[] = [];
  let noisy = 0;
  let total = 0;
  for (let y = 1; y < image.height - 1; y++) {
    for (let x = 1; x < image.width - 1; x++) {
      window.length = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          window.push(luminance[(y + dy) * image.width + x + dx]);
        }
      }
      window.sort((a, b) => a - b);
      if (Math.abs(luminance[y * image.width + x] - window[4]) > threshold) noisy++;
      total++;
    }
  }
  return noisy / total;
}

describe("ground tile", () => {
  let tile: RgbaImage;

  beforeAll(async () => {
    const texture = await loadPng("raw.png");
    tile = makeSeamlessTile(texture);
  });

  it("turns the AI texture into a 512x512 tile", () => {
    expect(tile.width).toBe(GROUND_TILE_SIZE);
    expect(tile.height).toBe(GROUND_TILE_SIZE);
    for (let i = 3; i < tile.data.length; i += 4) {
      expect(tile.data[i]).toBe(255);
    }
  });

  it("has no visible seam: wrapping edges jump no more than a small multiple of interior neighbours", () => {
    const { width, height } = tile;
    let seam = 0;
    let interior = 0;
    for (let y = 0; y < height; y++) {
      seam += pixelDelta(tile, indexOf(tile, width - 1, y), indexOf(tile, 0, y));
      for (let x = 1; x < width - 1; x++) {
        interior += pixelDelta(tile, indexOf(tile, x, y), indexOf(tile, x + 1, y));
      }
    }
    const seamAverage = seam / height;
    const interiorAverage = interior / (height * (width - 2));
    expect(seamAverage).toBeLessThanOrEqual(interiorAverage * 2 + 6);
  });

  it("smooths the AI speckle away, so the tile is grass rather than coloured snow", () => {
    expect(noiseRatio(tile)).toBeLessThan(0.01);
  });
});

describe("ground bake", () => {
  let tile: RgbaImage;
  let ground: RgbaImage;

  beforeAll(async () => {
    tile = await loadPng("tile.png");
    ground = await loadPng("ground.png");
  }, 60000);

  it("bakes the committed 1024x576 ground map", () => {
    expect(ground.width).toBe(MAP_WIDTH);
    expect(ground.height).toBe(MAP_HEIGHT);
  });

  it("is deterministic: the same tile bakes to the same pixels twice", () => {
    const first = bakeGround(tile);
    const second = bakeGround(tile);
    expect(first.width).toBe(ground.width);
    expect(first.height).toBe(ground.height);
    expect(first.data).toEqual(second.data);
    // 提交进库的 ground.png 必须就是脚本从 tile.png 重新烘焙出来的结果。
    expect(first.data).toEqual(ground.data);
  }, 60000);

  it("quantises to at most 32 colours and leaves no transparent pixel", () => {
    expect(countOpaqueColors(ground)).toBeLessThanOrEqual(GROUND_MAX_COLORS);
    expect(countOpaqueColors(ground)).toBeGreaterThan(8);
    let transparent = 0;
    for (let i = 3; i < ground.data.length; i += 4) {
      if (ground.data[i] !== 255) transparent++;
    }
    expect(transparent).toBe(0);
  });

  it("keeps the baked ground free of coloured snow", () => {
    // 2% 左右来自溪流、路缘这些真实的硬边，远低于原始 AI 样张的两成杂色。
    expect(noiseRatio(ground)).toBeLessThan(0.05);
  }, 30000);
});

describe("ground layout", () => {
  it("keeps the stream two to three tiles wide and crossing the whole map", () => {
    expect(STREAM.width).toBeGreaterThanOrEqual(TILE_SIZE * 2);
    expect(STREAM.width).toBeLessThanOrEqual(TILE_SIZE * 3);
    expect(streamCenterXAt(0)).toBeGreaterThan(0);
    expect(streamCenterXAt(0)).toBeLessThan(MAP_WIDTH);
    expect(streamCenterXAt(MAP_HEIGHT - 1)).toBeGreaterThan(0);
    expect(streamCenterXAt(MAP_HEIGHT - 1)).toBeLessThan(MAP_WIDTH);
    // 北边缘偏东、南边缘偏西才算斜穿。
    expect(streamCenterXAt(0)).toBeGreaterThan(streamCenterXAt(MAP_HEIGHT - 1));
  });

  it("puts the bridge across the stream, covering every water column under the deck", () => {
    const centerX = BRIDGE.x + BRIDGE.width / 2;
    const centerY = BRIDGE.y + BRIDGE.height / 2;
    expect(distanceToPolyline(centerX, centerY, STREAM.points)).toBeLessThanOrEqual(STREAM.width / 2);
    for (let y = BRIDGE.y; y < BRIDGE.y + BRIDGE.height; y++) {
      let firstWater = Infinity;
      let lastWater = -Infinity;
      for (let x = 0; x < MAP_WIDTH; x++) {
        if (distanceToPolyline(x + 0.5, y + 0.5, STREAM.points) > STREAM.width / 2) continue;
        firstWater = Math.min(firstWater, x);
        lastWater = Math.max(lastWater, x);
      }
      expect(firstWater, `第 ${y} 行桥面左边露水`).toBeGreaterThanOrEqual(BRIDGE.x);
      expect(lastWater, `第 ${y} 行桥面右边露水`).toBeLessThan(BRIDGE.x + BRIDGE.width);
    }
  });

  it("hands the dirt paths over inside the bridge footprint, so the deck has no grass gap", () => {
    const insideBridge = (point: { x: number; y: number }): boolean =>
      point.x >= BRIDGE.x &&
      point.x <= BRIDGE.x + BRIDGE.width &&
      point.y >= BRIDGE.y &&
      point.y <= BRIDGE.y + BRIDGE.height;
    expect(insideBridge(BRIDGE_APPROACH.points[BRIDGE_APPROACH.points.length - 1])).toBe(true);
    expect(insideBridge(MAPLE_TRAIL.points[0])).toBe(true);
  });

  it("keeps the stone street and plaza on dry land inside the map", () => {
    for (const rect of [MAIN_STREET, PLAZA]) {
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.y).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width).toBeLessThanOrEqual(MAP_WIDTH);
      expect(rect.y + rect.height).toBeLessThanOrEqual(MAP_HEIGHT);
      const points = [
        { x: rect.x, y: rect.y },
        { x: rect.x + rect.width, y: rect.y },
        { x: rect.x, y: rect.y + rect.height },
        { x: rect.x + rect.width, y: rect.y + rect.height },
      ];
      for (const point of points) {
        const distance = distanceToPolyline(point.x, point.y, STREAM.points);
        expect(distance, `石板路面贴着溪流：${point.x},${point.y}`).toBeGreaterThan(
          STREAM.width / 2 + STREAM.bankWidth,
        );
      }
    }
  });
});
