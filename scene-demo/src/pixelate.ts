import type { RgbaImage } from "ply2d";

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

/** 把 RGB 压成 24 位整数键，便于按颜色去重与缓存。 */
export function rgbKey(r: number, g: number, b: number): number {
  return (r << 16) | (g << 8) | b;
}

export interface SpriteBounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 下采样方式：`nearest` 守住单件硬边，`box` 用区域平均抹平地面底图这类大面积的颗粒。 */
export type DownsampleMode = "nearest" | "box";

export interface PixelateOptions {
  /** 纯色底的底色；不传则跳过抠图。 */
  keyColor?: RgbColor;
  /** 对底色偏向的容忍度，默认 0。 */
  keyTolerance?: number;
  /** 下采样方式，默认 `nearest`；地面底图这类大面积图像用 `box`。 */
  downsample?: DownsampleMode;
  /** 处理后精灵的最大宽度（逻辑像素）。 */
  maxWidth: number;
  /** 处理后精灵的最大高度（逻辑像素）。 */
  maxHeight: number;
  /** 统一调色板的最大颜色数。 */
  maxColors: number;
}

function copyImage(image: RgbaImage): RgbaImage {
  return {
    width: image.width,
    height: image.height,
    data: new Uint8ClampedArray(image.data),
  };
}

/**
 * 判断像素是否偏向纯色底：底色中高亮通道取最小值，减去低亮通道取最大值。
 * 例如洋红底（255,0,255）的偏向值为 min(r,b) - g，背景明显为正、自然色前景通常不为正。
 */
function keyDominance(r: number, g: number, b: number, keyColor: RgbColor): number {
  const channels: Array<[number, number]> = [
    [r, keyColor.r],
    [g, keyColor.g],
    [b, keyColor.b],
  ];
  let minHigh = Infinity;
  let maxLow = -Infinity;
  for (const [value, keyValue] of channels) {
    if (keyValue >= 128) {
      if (value < minHigh) minHigh = value;
    } else {
      if (value > maxLow) maxLow = value;
    }
  }
  if (minHigh === Infinity || maxLow === -Infinity) return -Infinity;
  return minHigh - maxLow;
}

/**
 * 按纯色底抠图：偏向值超过容忍度的像素（含被前景包围的同色洞）变为透明，其余像素保持原样。
 * 透明像素的 RGB 一并清零，避免后续缩放或合成时带回底色。
 */
export function removeSolidBackground(image: RgbaImage, keyColor: RgbColor, tolerance = 0): RgbaImage {
  const result = copyImage(image);
  const data = result.data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      continue;
    }
    if (keyDominance(data[i], data[i + 1], data[i + 2], keyColor) > tolerance) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 0;
    }
  }
  return result;
}

/** 找出非透明像素的包围盒；全透明时返回 null。 */
export function opaqueBounds(image: RgbaImage): SpriteBounds | null {
  let x0 = image.width;
  let y0 = image.height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (image.data[(y * image.width + x) * 4 + 3] === 0) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < x0) return null;
  return { x0, y0, x1, y1 };
}

/** 把包围盒裁成具体像素：越界部分按透明处理。 */
export function cropToBounds(image: RgbaImage, bounds: SpriteBounds): RgbaImage {
  const width = bounds.x1 - bounds.x0 + 1;
  const height = bounds.y1 - bounds.y0 + 1;
  if (width < 1 || height < 1) throw new RangeError(`裁剪框必须非空，收到 ${bounds.x0},${bounds.y0}..${bounds.x1},${bounds.y1}`);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const srcY = bounds.y0 + y;
    if (srcY < 0 || srcY >= image.height) continue;
    for (let x = 0; x < width; x++) {
      const srcX = bounds.x0 + x;
      if (srcX < 0 || srcX >= image.width) continue;
      const src = (srcY * image.width + srcX) * 4;
      const dst = (y * width + x) * 4;
      data[dst] = image.data[src];
      data[dst + 1] = image.data[src + 1];
      data[dst + 2] = image.data[src + 2];
      data[dst + 3] = image.data[src + 3];
    }
  }
  return { width, height, data };
}

/** 裁掉四周的全透明边；全透明时原样返回副本。 */
export function cropToOpaqueBounds(image: RgbaImage): RgbaImage {
  const bounds = opaqueBounds(image);
  if (!bounds) return copyImage(image);
  return cropToBounds(image, bounds);
}

/** 多帧非透明像素的并集包围盒；全部透明时返回 null。 */
export function unionOpaqueBounds(images: RgbaImage[]): SpriteBounds | null {
  let result: SpriteBounds | null = null;
  for (const image of images) {
    const bounds = opaqueBounds(image);
    if (!bounds) continue;
    result = result
      ? {
          x0: Math.min(result.x0, bounds.x0),
          y0: Math.min(result.y0, bounds.y0),
          x1: Math.max(result.x1, bounds.x1),
          y1: Math.max(result.y1, bounds.y1),
        }
      : bounds;
  }
  return result;
}

/**
 * 最近邻下采样：每个目标像素取对应源区域中心点的颜色，不混合、保留透明通道。
 * 目标尺寸大于源尺寸时同样按最近邻取样。
 */
export function downsampleNearest(image: RgbaImage, width: number, height: number): RgbaImage {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError(`目标尺寸必须是正整数，收到 ${width}x${height}`);
  }
  if (image.width === width && image.height === height) return copyImage(image);
  const data = new Uint8ClampedArray(width * height * 4);
  const scaleX = image.width / width;
  const scaleY = image.height / height;
  for (let y = 0; y < height; y++) {
    const srcY = Math.min(image.height - 1, Math.floor((y + 0.5) * scaleY));
    for (let x = 0; x < width; x++) {
      const srcX = Math.min(image.width - 1, Math.floor((x + 0.5) * scaleX));
      const src = (srcY * image.width + srcX) * 4;
      const dst = (y * width + x) * 4;
      if (image.data[src + 3] === 0) continue;
      data[dst] = image.data[src];
      data[dst + 1] = image.data[src + 1];
      data[dst + 2] = image.data[src + 2];
      data[dst + 3] = image.data[src + 3];
    }
  }
  return { width, height, data };
}

/**
 * 源像素在某个目标坐标上的覆盖权重：目标像素 t 覆盖源区间 [t*scale, (t+1)*scale)，
 * 与源像素 s 的覆盖长度就是权重，非整数倍缩放时两端像素按比例计入。
 */
function coverageWeights(sourceLength: number, targetLength: number): Array<Array<[number, number]>> {
  const scale = sourceLength / targetLength;
  const result: Array<Array<[number, number]>> = [];
  for (let target = 0; target < targetLength; target++) {
    const start = target * scale;
    const end = (target + 1) * scale;
    const entries: Array<[number, number]> = [];
    for (let source = Math.floor(start); source < sourceLength && source < end; source++) {
      const overlap = Math.min(end, source + 1) - Math.max(start, source);
      if (overlap > 0) entries.push([source, overlap]);
    }
    result.push(entries);
  }
  return result;
}

/**
 * 区域平均下采样：每个目标像素取所覆盖源区域的平均颜色，适合地面底图这类大面积图像。
 * 最近邻在 6×6 的源块里只取 1 个像素，会把原图的颗粒放大成雪花噪点；区域平均把颗粒抹平。
 * 颜色按 alpha 前置乘后平均，透明像素不会给边缘染上黑边；放大时按子像素覆盖面积取样。
 */
export function downsampleBox(image: RgbaImage, width: number, height: number): RgbaImage {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError(`目标尺寸必须是正整数，收到 ${width}x${height}`);
  }
  if (image.width === width && image.height === height) return copyImage(image);
  const data = new Uint8ClampedArray(width * height * 4);
  const columns = coverageWeights(image.width, width);
  const rows = coverageWeights(image.height, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let area = 0;
      let alphaSum = 0;
      let redSum = 0;
      let greenSum = 0;
      let blueSum = 0;
      for (const [sourceY, rowWeight] of rows[y]) {
        for (const [sourceX, columnWeight] of columns[x]) {
          const weight = rowWeight * columnWeight;
          area += weight;
          const src = (sourceY * image.width + sourceX) * 4;
          const alpha = image.data[src + 3] / 255;
          if (alpha === 0) continue;
          alphaSum += alpha * weight;
          redSum += image.data[src] * alpha * weight;
          greenSum += image.data[src + 1] * alpha * weight;
          blueSum += image.data[src + 2] * alpha * weight;
        }
      }
      if (area === 0 || alphaSum === 0) continue;
      const dst = (y * width + x) * 4;
      data[dst] = Math.round(redSum / alphaSum);
      data[dst + 1] = Math.round(greenSum / alphaSum);
      data[dst + 2] = Math.round(blueSum / alphaSum);
      data[dst + 3] = Math.round((alphaSum / area) * 255);
    }
  }
  return { width, height, data };
}

interface ColorBox {
  entries: RgbColor[];
  range: number;
  channel: "r" | "g" | "b";
}

function makeBox(entries: RgbColor[]): ColorBox {
  let minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
  for (const entry of entries) {
    if (entry.r < minR) minR = entry.r;
    if (entry.r > maxR) maxR = entry.r;
    if (entry.g < minG) minG = entry.g;
    if (entry.g > maxG) maxG = entry.g;
    if (entry.b < minB) minB = entry.b;
    if (entry.b > maxB) maxB = entry.b;
  }
  const spans: Array<[ColorBox["channel"], number]> = [
    ["r", maxR - minR],
    ["g", maxG - minG],
    ["b", maxB - minB],
  ];
  spans.sort((a, b) => b[1] - a[1]);
  return { entries, range: spans[0][1], channel: spans[0][0] };
}

function averageColor(entries: RgbColor[]): RgbColor {
  let r = 0, g = 0, b = 0;
  for (const entry of entries) {
    r += entry.r;
    g += entry.g;
    b += entry.b;
  }
  const n = entries.length;
  return { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) };
}

interface PaletteLookup {
  /** 输入颜色数不超过上限时为 null，表示无需量化。 */
  palette: RgbColor[] | null;
  lookup: Map<number, RgbColor>;
}

function buildPalette(images: RgbaImage[], maxColors: number): PaletteLookup {
  const opaque: RgbColor[] = [];
  const unique = new Set<number>();
  for (const image of images) {
    for (let i = 0; i < image.data.length; i += 4) {
      if (image.data[i + 3] === 0) continue;
      const r = image.data[i], g = image.data[i + 1], b = image.data[i + 2];
      opaque.push({ r, g, b });
      unique.add(rgbKey(r, g, b));
    }
  }
  if (unique.size <= maxColors) return { palette: null, lookup: new Map() };

  let boxes: ColorBox[] = [makeBox(opaque)];
  while (boxes.length < maxColors) {
    let splitIndex = -1;
    let bestRange = 0;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].entries.length > 1 && boxes[i].range > bestRange) {
        bestRange = boxes[i].range;
        splitIndex = i;
      }
    }
    if (splitIndex < 0) break;
    const box = boxes[splitIndex];
    const channel = box.channel;
    const sorted = box.entries.slice().sort((a, b) => a[channel] - b[channel]);
    const mid = sorted.length >> 1;
    boxes.splice(splitIndex, 1, makeBox(sorted.slice(0, mid)), makeBox(sorted.slice(mid)));
  }

  return { palette: boxes.map((box) => averageColor(box.entries)), lookup: new Map() };
}

function mapToPalette(image: RgbaImage, { palette, lookup }: PaletteLookup): RgbaImage {
  const result = copyImage(image);
  if (!palette) return result;
  for (let i = 0; i < result.data.length; i += 4) {
    if (result.data[i + 3] === 0) continue;
    const r = result.data[i], g = result.data[i + 1], b = result.data[i + 2];
    const key = rgbKey(r, g, b);
    let mapped = lookup.get(key);
    if (!mapped) {
      let best = palette[0];
      let bestDistance = Infinity;
      for (const color of palette) {
        const dr = color.r - r, dg = color.g - g, db = color.b - b;
        const distance = dr * dr + dg * dg + db * db;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = color;
        }
      }
      mapped = best;
      lookup.set(key, mapped);
    }
    result.data[i] = mapped.r;
    result.data[i + 1] = mapped.g;
    result.data[i + 2] = mapped.b;
  }
  return result;
}

/**
 * 用中位切分（median cut）把非透明像素的颜色统一到最多 `maxColors` 色的调色板。
 * 只量化 RGB，透明像素原样保留，透明通道不变。
 */
export function quantizeColors(image: RgbaImage, maxColors: number): RgbaImage {
  if (!Number.isInteger(maxColors) || maxColors < 1) {
    throw new RangeError(`maxColors 必须是正整数，收到 ${maxColors}`);
  }
  return mapToPalette(image, buildPalette([image], maxColors));
}

/**
 * 单件像素化流水线：可选纯色底抠图 → 裁掉透明边 → 保持宽高比缩到限定框内（最近邻或区域平均）→ 统一调色板量化。
 * 输出可直接按 1:1 逻辑像素放到 320×180 场景画布上。
 */
export function pixelateSprite(image: RgbaImage, options: PixelateOptions): RgbaImage {
  return pixelateFrames([image], options)[0];
}

/**
 * 多帧同构图精灵的像素化流水线：各帧分别抠图，之后共用并集包围盒裁剪、
 * 同一缩放比例与同一降采样方式下采样、同一套调色板量化，保证交替显示时轮廓与配色都对齐。
 */
export function pixelateFrames(images: RgbaImage[], options: PixelateOptions): RgbaImage[] {
  const { keyColor, keyTolerance = 0, downsample = "nearest", maxWidth, maxHeight, maxColors } = options;
  if (images.length === 0) throw new RangeError("至少需要一帧图像");
  if (downsample !== "nearest" && downsample !== "box") {
    throw new RangeError(`downsample 只支持 nearest 或 box，收到 ${String(downsample)}`);
  }
  if (!Number.isInteger(maxWidth) || !Number.isInteger(maxHeight) || maxWidth < 1 || maxHeight < 1) {
    throw new RangeError(`精灵最大尺寸必须是正整数，收到 ${maxWidth}x${maxHeight}`);
  }
  if (!Number.isInteger(maxColors) || maxColors < 1) {
    throw new RangeError(`maxColors 必须是正整数，收到 ${maxColors}`);
  }

  const keyed = images.map((image) => (keyColor ? removeSolidBackground(image, keyColor, keyTolerance) : image));
  const bounds = unionOpaqueBounds(keyed);
  if (!bounds) return keyed.map(copyImage);
  const boxWidth = bounds.x1 - bounds.x0 + 1;
  const boxHeight = bounds.y1 - bounds.y0 + 1;
  const scale = Math.min(1, maxWidth / boxWidth, maxHeight / boxHeight);
  const width = Math.max(1, Math.min(maxWidth, Math.round(boxWidth * scale)));
  const height = Math.max(1, Math.min(maxHeight, Math.round(boxHeight * scale)));

  const sampler = downsample === "box" ? downsampleBox : downsampleNearest;
  const downsampled = keyed.map((image) =>
    sampler(cropToBounds(image, bounds), width, height),
  );
  const palette = buildPalette(downsampled, maxColors);
  return downsampled.map((frame) => mapToPalette(frame, palette));
}
