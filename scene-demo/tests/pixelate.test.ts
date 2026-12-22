import { describe, expect, it } from "vitest";
import type { RgbaImage } from "ply2d";
import {
  cropToBounds,
  cropToOpaqueBounds,
  downsampleNearest,
  opaqueBounds,
  pixelateFrames,
  pixelateSprite,
  quantizeColors,
  removeSolidBackground,
  unionOpaqueBounds,
} from "../src/pixelate";

const MAGENTA_KEY = { r: 255, g: 0, b: 255 };

function rgba(r: number, g: number, b: number, a = 255): [number, number, number, number] {
  return [r, g, b, a];
}

function makeImage(width: number, height: number, pixels: Array<[number, number, number, number]>): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  pixels.forEach((pixel, index) => data.set(pixel, index * 4));
  return { width, height, data };
}

function pixelAt(image: RgbaImage, x: number, y: number): [number, number, number, number] {
  const i = (y * image.width + x) * 4;
  return [image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3]];
}

describe("removeSolidBackground", () => {
  it("removes magenta background pixels including slightly noisy ones and keeps foreground", () => {
    const image = makeImage(4, 1, [
      rgba(255, 0, 255),
      rgba(221, 18, 240),
      rgba(118, 168, 92),
      rgba(112, 82, 54),
    ]);

    const result = removeSolidBackground(image, MAGENTA_KEY);

    expect(pixelAt(result, 0, 0)).toEqual(rgba(0, 0, 0, 0));
    expect(pixelAt(result, 1, 0)).toEqual(rgba(0, 0, 0, 0));
    expect(pixelAt(result, 2, 0)).toEqual(rgba(118, 168, 92));
    expect(pixelAt(result, 3, 0)).toEqual(rgba(112, 82, 54));
  });

  it("removes enclosed key-colored holes as well as border background", () => {
    const image = makeImage(3, 3, [
      rgba(90, 140, 70), rgba(90, 140, 70), rgba(90, 140, 70),
      rgba(90, 140, 70), rgba(255, 0, 255), rgba(90, 140, 70),
      rgba(90, 140, 70), rgba(90, 140, 70), rgba(90, 140, 70),
    ]);

    const result = removeSolidBackground(image, MAGENTA_KEY);

    expect(pixelAt(result, 1, 1)).toEqual(rgba(0, 0, 0, 0));
    expect(pixelAt(result, 0, 0)).toEqual(rgba(90, 140, 70));
  });

  it("keeps pixels whose magenta bias stays under the tolerance", () => {
    const image = makeImage(1, 1, [rgba(160, 140, 150)]);
    const result = removeSolidBackground(image, MAGENTA_KEY, 20);
    expect(pixelAt(result, 0, 0)).toEqual(rgba(160, 140, 150));
  });
});

describe("opaqueBounds and cropToOpaqueBounds", () => {
  it("finds the bounding box of non-transparent pixels and crops to it", () => {
    const image = makeImage(4, 4, new Array(16).fill(rgba(0, 0, 0, 0)));
    image.data.set(rgba(20, 40, 60), (1 * 4 + 1) * 4);
    image.data.set(rgba(70, 80, 90), (2 * 4 + 2) * 4);

    expect(opaqueBounds(image)).toEqual({ x0: 1, y0: 1, x1: 2, y1: 2 });

    const cropped = cropToOpaqueBounds(image);
    expect(cropped.width).toBe(2);
    expect(cropped.height).toBe(2);
    expect(pixelAt(cropped, 0, 0)).toEqual(rgba(20, 40, 60));
    expect(pixelAt(cropped, 1, 1)).toEqual(rgba(70, 80, 90));
  });

  it("returns the original size when every pixel is transparent", () => {
    const image = makeImage(2, 2, new Array(4).fill(rgba(0, 0, 0, 0)));
    expect(opaqueBounds(image)).toBeNull();
    const cropped = cropToOpaqueBounds(image);
    expect(cropped.width).toBe(2);
    expect(cropped.height).toBe(2);
  });
});

describe("downsampleNearest", () => {
  it("samples pixel centers without blending and preserves transparency", () => {
    const image = makeImage(4, 4, [
      rgba(1, 0, 0), rgba(2, 0, 0), rgba(3, 0, 0), rgba(4, 0, 0),
      rgba(5, 0, 0), rgba(6, 0, 0), rgba(7, 0, 0), rgba(8, 0, 0),
      rgba(9, 0, 0), rgba(10, 0, 0), rgba(11, 0, 0), rgba(12, 0, 0),
      rgba(13, 0, 0), rgba(14, 0, 0), rgba(15, 0, 0), rgba(0, 0, 0, 0),
    ]);

    const result = downsampleNearest(image, 2, 2);

    // 中心采样：4×4 → 2×2 取 (1,1)、(3,1)、(1,3)、(3,3)
    expect(pixelAt(result, 0, 0)).toEqual(rgba(6, 0, 0));
    expect(pixelAt(result, 1, 0)).toEqual(rgba(8, 0, 0));
    expect(pixelAt(result, 0, 1)).toEqual(rgba(14, 0, 0));
    expect(pixelAt(result, 1, 1)).toEqual(rgba(0, 0, 0, 0));
  });

  it("returns a copy unchanged when the size already matches", () => {
    const image = makeImage(1, 1, [rgba(10, 20, 30)]);
    const result = downsampleNearest(image, 1, 1);
    expect(result).not.toBe(image);
    expect(pixelAt(result, 0, 0)).toEqual(rgba(10, 20, 30));
  });
});

describe("quantizeColors", () => {
  it("limits opaque colors to the palette size while keeping alpha and dimensions", () => {
    const pixels: Array<[number, number, number, number]> = [];
    for (let i = 0; i < 64; i++) {
      pixels.push(rgba(i * 4, 255 - i * 4, (i * 37) % 256));
    }
    pixels.push(rgba(0, 0, 0, 0));
    const image = makeImage(65, 1, pixels);

    const result = quantizeColors(image, 8);

    const palette = new Set<string>();
    for (let x = 0; x < 64; x++) {
      const [r, g, b, a] = pixelAt(result, x, 0);
      expect(a).toBe(255);
      palette.add(`${r},${g},${b}`);
    }
    expect(palette.size).toBeLessThanOrEqual(8);
    expect(pixelAt(result, 64, 0)).toEqual(rgba(0, 0, 0, 0));
  });

  it("leaves images with few enough colors untouched", () => {
    const image = makeImage(2, 1, [rgba(10, 20, 30), rgba(40, 50, 60)]);
    const result = quantizeColors(image, 32);
    expect(pixelAt(result, 0, 0)).toEqual(rgba(10, 20, 30));
    expect(pixelAt(result, 1, 0)).toEqual(rgba(40, 50, 60));
  });
});

describe("pixelateSprite", () => {
  it("cuts the key, crops, fits within the box preserving aspect, and quantizes", () => {
    // 8×4 图像：中间 4×2 洋红背景上画 2×2 前景，其余也是洋红
    const pixels: Array<[number, number, number, number]> = [];
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 8; x++) {
        const isTree = x >= 3 && x <= 4 && y >= 1 && y <= 2;
        if (!isTree) {
          pixels.push(rgba(255, 0, 255));
        } else {
          pixels.push(x === 3 ? rgba(60, 140, 70) : rgba(180, 90, 50));
        }
      }
    }
    const image = makeImage(8, 4, pixels);

    const result = pixelateSprite(image, {
      keyColor: MAGENTA_KEY,
      maxWidth: 2,
      maxHeight: 2,
      maxColors: 2,
    });

    expect(result.width).toBe(2);
    expect(result.height).toBe(2);
    expect(pixelAt(result, 0, 0)[3]).toBe(255);
    expect(pixelAt(result, 1, 0)[3]).toBe(255);
    expect(pixelAt(result, 0, 0)).toEqual(rgba(60, 140, 70));
    expect(pixelAt(result, 1, 0)).toEqual(rgba(180, 90, 50));
  });

  it("keeps aspect ratio when only one axis is the constraint", () => {
    const pixels: Array<[number, number, number, number]> = [];
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 4; x++) {
        pixels.push(rgba(40, 120, 60));
      }
    }
    const image = makeImage(4, 8, pixels);

    const result = pixelateSprite(image, { maxWidth: 10, maxHeight: 4, maxColors: 16 });

    expect(result.width).toBe(2);
    expect(result.height).toBe(4);
  });
});

describe("unionOpaqueBounds and cropToBounds", () => {
  it("unions opaque bounds across frames and treats out-of-range crop pixels as transparent", () => {
    const frameA = makeImage(4, 1, [rgba(10, 20, 30), rgba(0, 0, 0, 0), rgba(0, 0, 0, 0), rgba(0, 0, 0, 0)]);
    const frameB = makeImage(4, 1, [rgba(0, 0, 0, 0), rgba(0, 0, 0, 0), rgba(0, 0, 0, 0), rgba(40, 50, 60)]);

    expect(unionOpaqueBounds([frameA, frameB])).toEqual({ x0: 0, y0: 0, x1: 3, y1: 0 });
    expect(unionOpaqueBounds([makeImage(1, 1, [rgba(0, 0, 0, 0)])])).toBeNull();

    const clipped = cropToBounds(frameA, { x0: -1, y0: 0, x1: 1, y1: 0 });
    expect(clipped.width).toBe(3);
    expect(clipped.height).toBe(1);
    expect(pixelAt(clipped, 0, 0)).toEqual(rgba(0, 0, 0, 0));
    expect(pixelAt(clipped, 1, 0)).toEqual(rgba(10, 20, 30));
  });
});

describe("pixelateFrames", () => {
  it("shares one crop box and output size so differing frames stay aligned pixel for pixel", () => {
    const frameA = makeImage(4, 1, [rgba(40, 140, 70), rgba(30, 100, 200), rgba(255, 0, 255), rgba(255, 0, 255)]);
    const frameB = makeImage(4, 1, [rgba(255, 0, 255), rgba(30, 100, 200), rgba(40, 140, 70), rgba(255, 0, 255)]);

    const [outA, outB] = pixelateFrames([frameA, frameB], {
      keyColor: MAGENTA_KEY,
      maxWidth: 4,
      maxHeight: 2,
      maxColors: 16,
    });

    expect(outA.width).toBe(3);
    expect(outA.height).toBe(1);
    expect(outB.width).toBe(outA.width);
    expect(outB.height).toBe(outA.height);
    expect(pixelAt(outA, 0, 0)).toEqual(rgba(40, 140, 70));
    expect(pixelAt(outA, 1, 0)).toEqual(rgba(30, 100, 200));
    expect(pixelAt(outA, 2, 0)).toEqual(rgba(0, 0, 0, 0));
    expect(pixelAt(outB, 0, 0)).toEqual(rgba(0, 0, 0, 0));
    expect(pixelAt(outB, 1, 0)).toEqual(rgba(30, 100, 200));
    expect(pixelAt(outB, 2, 0)).toEqual(rgba(40, 140, 70));
  });

  it("quantizes all frames with the same palette so identical source colors stay identical", () => {
    const frameA = makeImage(2, 1, [rgba(10, 10, 10), rgba(200, 40, 40)]);
    const frameB = makeImage(2, 1, [rgba(230, 220, 210), rgba(200, 40, 40)]);

    const [outA, outB] = pixelateFrames([frameA, frameB], {
      maxWidth: 2,
      maxHeight: 1,
      maxColors: 2,
    });

    const palette = new Set<string>();
    for (const frame of [outA, outB]) {
      for (let x = 0; x < frame.width; x++) {
        const [r, g, b] = pixelAt(frame, x, 0);
        palette.add(`${r},${g},${b}`);
      }
    }
    expect(palette.size).toBeLessThanOrEqual(2);
    expect(pixelAt(outA, 1, 0)).toEqual(pixelAt(outB, 1, 0));
  });
});
