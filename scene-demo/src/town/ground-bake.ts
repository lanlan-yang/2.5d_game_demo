import type { RgbaImage } from "ply2d";
import { downsampleBox, quantizeColors, rgbKey, type RgbColor } from "../pixelate.ts";
import { MAP_HEIGHT, MAP_WIDTH } from "./constants.ts";
import {
  DIRT_PATHS,
  MAIN_STREET,
  PLAZA,
  STREAM,
  distanceToPolyline,
  rectContains,
  type GroundRect,
  type GroundStroke,
} from "./ground-layout.ts";

/** 无缝样张的边长：AI 出的地表材质样张一律先缩到这个尺寸再平铺。 */
export const GROUND_TILE_SIZE = 512;

/** 地面底图允许的颜色数上限。 */
export const GROUND_MAX_COLORS = 32;

/** 草地自己分到的颜色数：剩下的配额留给石板、土路、岸线与溪水。 */
export const GRASS_COLOR_COUNT = 17;

/** 草地颗粒替换的比例：低到只是细颗粒，不会变成雪花。 */
const GRASS_GRAIN_RATIO = 0.03;

/** 颗粒只会替换成这个距离以内的草色，避免亮暗大跳。 */
const GRASS_GRAIN_MAX_DISTANCE = 26 * 26 * 3;

/** 石板一格的宽高：主街与广场共用同一套错缝，铺装连成一片。 */
const STONE_SLAB_WIDTH = 18;
const STONE_SLAB_HEIGHT = 10;

/** 石板沟缝、深、中、亮四档。 */
const STONE_COLORS: RgbColor[] = [
  { r: 108, g: 106, b: 100 },
  { r: 128, g: 126, b: 120 },
  { r: 150, g: 148, b: 140 },
  { r: 170, g: 168, b: 158 },
];

/** 土路：踩实的深色、常用色、干土亮色。 */
const DIRT_COLORS: RgbColor[] = [
  { r: 124, g: 96, b: 64 },
  { r: 146, g: 114, b: 78 },
  { r: 168, g: 136, b: 96 },
];

/** 岸线沙土：深、中、亮。 */
const BANK_COLORS: RgbColor[] = [
  { r: 134, g: 118, b: 84 },
  { r: 156, g: 140, b: 102 },
  { r: 176, g: 160, b: 120 },
];

/** 溪水：深处、中间、浅处、波光高光、水岸暗边。 */
const WATER_COLORS: RgbColor[] = [
  { r: 54, g: 100, b: 114 },
  { r: 70, g: 124, b: 138 },
  { r: 92, g: 148, b: 158 },
  { r: 128, g: 178, b: 182 },
  { r: 40, g: 80, b: 94 },
];

/** 确定性哈希：同一坐标与盐值永远得到同一个 [0,1) 小数，杜绝 Math.random。 */
function hash2(x: number, y: number, salt = 0): number {
  let h = (x * 374761393 + y * 668265263 + salt * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 三次平滑插值，用于无缝化的边缘权重。 */
function smoothstep01(t: number): number {
  return t * t * (3 - 2 * t);
}

/** 像素离最近一条边的权重：贴边为 1，离边 band 像素及以上为 0，中间平滑过渡。 */
function edgeWeight(position: number, size: number, band: number): number {
  const distance = Math.min(position, size - 1 - position);
  if (distance >= band) return 0;
  return 1 - smoothstep01(distance / band);
}

/**
 * 无缝化：把整张样张和「平移半张」的副本按边缘权重交叉淡化。
 * 贴边的像素完全取平移副本，而平移副本的左右两列在原图里正好相邻，
 * 所以拼起来上下左右都接得上；中间区域权重为 0，纹理不被抹糊。
 */
function blendWrapped(tile: RgbaImage, band = 64): RgbaImage {
  const { width, height, data } = tile;
  const result = new Uint8ClampedArray(data.length);
  const halfWidth = Math.floor(width / 2);
  const halfHeight = Math.floor(height / 2);
  for (let y = 0; y < height; y++) {
    const shiftedRow = ((y + halfHeight) % height) * width;
    for (let x = 0; x < width; x++) {
      const alpha = Math.max(edgeWeight(x, width, band), edgeWeight(y, height, band));
      const dst = (y * width + x) * 4;
      if (alpha <= 0) {
        result[dst] = data[dst];
        result[dst + 1] = data[dst + 1];
        result[dst + 2] = data[dst + 2];
        result[dst + 3] = data[dst + 3];
        continue;
      }
      const shifted = (shiftedRow + ((x + halfWidth) % width)) * 4;
      for (let channel = 0; channel < 3; channel++) {
        result[dst + channel] = Math.round(
          data[dst + channel] * (1 - alpha) + data[shifted + channel] * alpha,
        );
      }
      result[dst + 3] = 255;
    }
  }
  return { width, height, data: result };
}

/**
 * 从 AI 地表样张做出一张可平铺的 512×512 样张：区域平均缩到目标尺寸
 * （大面积贴图不用最近邻，避免把颗粒放大成雪花）→ 无缝化 → 抹掉逐像素杂色。
 * 抹平放在无缝化之后：3×3 环形均值四边回绕，不会把接缝重新弄出来。
 */
export function makeSeamlessTile(texture: RgbaImage): RgbaImage {
  if (texture.width < 2 || texture.height < 2) throw new RangeError("地表样张不能为空");
  const downsampled = downsampleBox(texture, GROUND_TILE_SIZE, GROUND_TILE_SIZE);
  return smoothTile(blendWrapped(downsampled), 1);
}

/** 把一张样张按 1:1 像素平铺成整张地图大小的图像。 */
export function tileImage(tile: RgbaImage, width: number, height: number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sourceRow = (y % tile.height) * tile.width;
    for (let x = 0; x < width; x++) {
      const source = (sourceRow + (x % tile.width)) * 4;
      const dst = (y * width + x) * 4;
      data[dst] = tile.data[source];
      data[dst + 1] = tile.data[source + 1];
      data[dst + 2] = tile.data[source + 2];
      data[dst + 3] = 255;
    }
  }
  return { width, height, data };
}

/**
 * 环形均值模糊：四边回绕，模糊后仍然可以平铺。
 * 3×3 一遍就够：AI 样张的颗粒是逐像素的高频杂色，直接量化到十几个草色会是彩色雪花，
 * 先抹一遍再量化才是「草地」而不是「电视雪花」。
 */
function smoothTile(tile: RgbaImage, radius: number): RgbaImage {
  const { width, height, data } = tile;
  const result = new Uint8ClampedArray(data.length);
  const span = radius * 2 + 1;
  const area = span * span;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        const sourceY = (y + dy + height) % height;
        for (let dx = -radius; dx <= radius; dx++) {
          const sourceX = (x + dx + width) % width;
          const source = (sourceY * width + sourceX) * 4;
          red += data[source];
          green += data[source + 1];
          blue += data[source + 2];
        }
      }
      const dst = (y * width + x) * 4;
      result[dst] = Math.round(red / area);
      result[dst + 1] = Math.round(green / area);
      result[dst + 2] = Math.round(blue / area);
      result[dst + 3] = 255;
    }
  }
  return { width, height, data: result };
}

/** 直接写一个像素的 RGB，alpha 固定不透明。 */
function setPixel(image: RgbaImage, x: number, y: number, color: RgbColor): void {
  const dst = (y * image.width + x) * 4;
  image.data[dst] = color.r;
  image.data[dst + 1] = color.g;
  image.data[dst + 2] = color.b;
  image.data[dst + 3] = 255;
}

/**
 * 给草地加一层克制的颗粒：按哈希挑少量像素换成调色板里另一个相近的草色。
 * 只在草色之间替换，颜色总数不变；替换比例低，4 倍放大下是细颗粒而不是雪花。
 */
function applyGrassGrain(grass: RgbaImage, palette: RgbColor[]): void {
  // 每个草色预先挑好「最近的另一个草色」，逐像素时只做一次哈希与查表。
  const nearest = new Map<number, RgbColor>();
  for (const color of palette) {
    let best = color;
    let bestDistance = GRASS_GRAIN_MAX_DISTANCE;
    for (const candidate of palette) {
      if (candidate === color) continue;
      const dr = candidate.r - color.r;
      const dg = candidate.g - color.g;
      const db = candidate.b - color.b;
      const distance = dr * dr + dg * dg + db * db;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = candidate;
      }
    }
    nearest.set(rgbKey(color.r, color.g, color.b), best);
  }
  for (let y = 0; y < grass.height; y++) {
    for (let x = 0; x < grass.width; x++) {
      if (hash2(x, y, 5) >= GRASS_GRAIN_RATIO) continue;
      const dst = (y * grass.width + x) * 4;
      const target = nearest.get(rgbKey(grass.data[dst], grass.data[dst + 1], grass.data[dst + 2]))!;
      grass.data[dst] = target.r;
      grass.data[dst + 1] = target.g;
      grass.data[dst + 2] = target.b;
    }
  }
}

/** 把包围盒裁到图像范围内，逐像素回调；土路、石板、溪流都只遍历自己覆盖的那一块。 */
function forEachInBounds(
  image: RgbaImage,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  visit: (x: number, y: number) => void,
): void {
  const x0 = Math.max(0, Math.floor(minX));
  const y0 = Math.max(0, Math.floor(minY));
  const x1 = Math.min(image.width - 1, Math.ceil(maxX));
  const y1 = Math.min(image.height - 1, Math.ceil(maxY));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) visit(x, y);
  }
}

/** 画一条土路：按到折线的距离判定落点，边缘一像素踩实，内部掺少量亮土颗粒。 */
function drawDirtStroke(image: RgbaImage, stroke: GroundStroke): void {
  const half = stroke.width / 2;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of stroke.points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  forEachInBounds(image, minX - half - 1, minY - half - 1, maxX + half + 1, maxY + half + 1, (x, y) => {
    const distance = distanceToPolyline(x + 0.5, y + 0.5, stroke.points);
    if (distance > half) return;
    const tone = distance > half - 1.2 ? 0 : hash2(x, y, 7) < 0.18 ? 2 : 1;
    setPixel(image, x, y, DIRT_COLORS[tone]);
  });
}

/**
 * 画一整片石板铺装：错缝铺 18×10 的石板，沟缝与铺装外缘用暗色，单块石板在中间两档里轻微跳色。
 * 主街与广场按并集处理，共用一套错缝与一条外缘，交界处不会多出一条假路缘。
 * 石板网格按地图像素绝对坐标排，两块矩形拼接时纹路对得上。
 */
function drawStoneArea(image: RgbaImage, rects: GroundRect[]): void {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const rect of rects) {
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width - 1);
    maxY = Math.max(maxY, rect.y + rect.height - 1);
  }
  const isStone = (x: number, y: number): boolean => rects.some((rect) => rectContains(rect, x, y));
  forEachInBounds(image, minX, minY, maxX, maxY, (x, y) => {
    if (!isStone(x, y)) return;
    const row = Math.floor(y / STONE_SLAB_HEIGHT);
    const offset = (row % 2) * Math.floor(STONE_SLAB_WIDTH / 2);
    const shiftedX = x + offset;
    const column = Math.floor(shiftedX / STONE_SLAB_WIDTH);
    const onGrout = y % STONE_SLAB_HEIGHT === 0 || shiftedX % STONE_SLAB_WIDTH === 0;
    const onCurb =
      !isStone(x - 1, y) || !isStone(x + 1, y) || !isStone(x, y - 1) || !isStone(x, y + 1);
    let tone: number;
    if (onCurb) tone = 1;
    else if (onGrout) tone = 0;
    else {
      const roll = hash2(column, row, 3);
      tone = roll < 0.6 ? 2 : roll < 0.92 ? 3 : 1;
    }
    setPixel(image, x, y, STONE_COLORS[tone]);
  });
}

/**
 * 画溪流：水由深到浅分成三档，水面叠稀疏的横向波光；水岸一像素暗边，
 * 外侧 6 像素沙土岸线，岸上撒少量深色与亮色颗粒。溪流最后画，压过路与街。
 */
function drawStream(image: RgbaImage): void {
  const half = STREAM.width / 2;
  const outer = half + STREAM.bankWidth;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of STREAM.points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  forEachInBounds(image, minX - outer - 1, minY - outer - 1, maxX + outer + 1, maxY + outer + 1, (x, y) => {
    const distance = distanceToPolyline(x + 0.5, y + 0.5, STREAM.points);
    if (distance > outer) return;
    if (distance <= half) {
      let tone: number;
      if (distance > half - 1) tone = 4;
      else if (distance > half * 0.72) tone = 2;
      else if (distance > half * 0.4) tone = 1;
      else tone = 0;
      // 每 12 行来两条断开的横线，横向错开 7 像素，避免波光排成整齐的方格。
      if (tone <= 1 && y % 12 < 2 && (x + Math.floor(y / 12) * 7) % 22 < 8) tone = 3;
      setPixel(image, x, y, WATER_COLORS[tone]);
      return;
    }
    const bankTone =
      distance > outer - 1 ? 0 : hash2(x, y, 11) < 0.22 ? 0 : hash2(x, y, 12) < 0.18 ? 2 : 1;
    setPixel(image, x, y, BANK_COLORS[bankTone]);
  });
}

/**
 * 烘焙整张 1024×576 的地面底图：草地样张量化 → 平铺整张地图并撒颗粒 → 土路 → 石板街与广场 → 溪流与岸线。
 * 无缝样张在 `makeSeamlessTile` 里已经抹过一遍高频颗粒，这里只量化，不再二次模糊。
 * 同一张样张两次调用逐像素一致；输出不带 alpha 空洞，颜色数不超过 32。
 */
export function bakeGround(tile: RgbaImage): RgbaImage {
  const grassTile = quantizeColors(tile, GRASS_COLOR_COUNT);
  const grassPalette: RgbColor[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < grassTile.data.length; i += 4) {
    const key = rgbKey(grassTile.data[i], grassTile.data[i + 1], grassTile.data[i + 2]);
    if (seen.has(key)) continue;
    seen.add(key);
    grassPalette.push({ r: grassTile.data[i], g: grassTile.data[i + 1], b: grassTile.data[i + 2] });
  }

  const ground = tileImage(grassTile, MAP_WIDTH, MAP_HEIGHT);
  applyGrassGrain(ground, grassPalette);
  for (const path of DIRT_PATHS) drawDirtStroke(ground, path);
  drawStoneArea(ground, [MAIN_STREET, PLAZA]);
  drawStream(ground);
  return ground;
}

/** 从 AI 地表样张一路做到烘焙底图：先出无缝样张，再按排版参数作画。 */
export function bakeGroundFromTexture(texture: RgbaImage): { tile: RgbaImage; ground: RgbaImage } {
  const tile = makeSeamlessTile(texture);
  return { tile, ground: bakeGround(tile) };
}

/** 统计不透明像素的颜色数，命令行与测试共用。 */
export function countOpaqueColors(image: RgbaImage): number {
  const colors = new Set<number>();
  for (let i = 0; i < image.data.length; i += 4) {
    if (image.data[i + 3] === 0) continue;
    colors.add(rgbKey(image.data[i], image.data[i + 1], image.data[i + 2]));
  }
  return colors.size;
}
