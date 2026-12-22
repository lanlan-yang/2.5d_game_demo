/**
 * 地面底图的确定性烘焙：草地、石板铺装、土路、溪流与岸线全部由代码画出来，
 * 不依赖任何外部材质样张。同一份参数重跑逐像素一致，产物直接进版本库并被测试比对。
 *
 * 溪流是唯一的动画部分：`GROUND_FRAME_COUNT` 帧共用同一张草地与岸线，只有水面波纹每帧向下游移动，
 * 帧间隔循环播放就是活水。
 */
import type { RgbaImage } from "ply2d";
import { rgbKey, type RgbColor } from "../pixelate.ts";
import { MAP_HEIGHT, MAP_WIDTH } from "./constants.ts";
import { forEachPixel, paintGrass, paintStream } from "./ground-paint.ts";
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
import { hash2 } from "./noise.ts";

/** 地面底图的颜色数上限：草地 7 + 小花 4 + 溪水 6 + 岸线 6 + 石板 4 + 土路 3。 */
export const GROUND_MAX_COLORS = 64;

/** 水面动画帧数。 */
export const GROUND_FRAME_COUNT = 4;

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

/** 土路：踩实的深色、常用色、干土亮色。取值按整图 key-art-03 的土路亮度分位抽。 */
const DIRT_COLORS: RgbColor[] = [
  { r: 159, g: 119, b: 72 },
  { r: 199, g: 150, b: 77 },
  { r: 214, g: 166, b: 83 },
];

/** 直接写一个像素的 RGB，alpha 固定不透明。 */
function setPixel(image: RgbaImage, x: number, y: number, color: RgbColor): void {
  const dst = (y * image.width + x) * 4;
  image.data[dst] = color.r;
  image.data[dst + 1] = color.g;
  image.data[dst + 2] = color.b;
  image.data[dst + 3] = 255;
}

/** 画一条土路：按到折线的距离判定落点，边缘一像素踩实，内部掺少量亮土颗粒。 */
function drawDirtStroke(image: RgbaImage, stroke: GroundStroke): void {
  const half = stroke.width / 2;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of stroke.points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  forEachPixel(image, minX - half - 1, minY - half - 1, maxX + half + 1, maxY + half + 1, (x, y) => {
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
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const rect of rects) {
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width - 1);
    maxY = Math.max(maxY, rect.y + rect.height - 1);
  }
  const isStone = (x: number, y: number): boolean => rects.some((rect) => rectContains(rect, x, y));
  forEachPixel(image, minX, minY, maxX, maxY, (x, y) => {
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

/** 不含水的一层：草地、土路、石板主街与广场。四帧共用这一层，避免重复画四遍草地。 */
function bakeGroundBase(): RgbaImage {
  const ground: RgbaImage = {
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    data: new Uint8ClampedArray(MAP_WIDTH * MAP_HEIGHT * 4),
  };
  paintGrass(ground);
  for (const path of DIRT_PATHS) drawDirtStroke(ground, path);
  drawStoneArea(ground, [MAIN_STREET, PLAZA]);
  return ground;
}

/** 烘一帧完整地面：在不含水的那一层上画溪流与岸线，`frame` 只决定水面波纹的相位。 */
export function bakeGroundFrame(frame: number): RgbaImage {
  const ground = bakeGroundBase();
  paintStream(ground, STREAM, frame, GROUND_FRAME_COUNT);
  return ground;
}

/**
 * 烘全部水面动画帧。四帧的草地、石板与岸线逐像素一致，只有水面波纹不同，
 * 播放时岸不动、水在流。
 */
export function bakeGroundFrames(): RgbaImage[] {
  const base = bakeGroundBase();
  return Array.from({ length: GROUND_FRAME_COUNT }, (_, frame) => {
    const ground: RgbaImage = {
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      data: new Uint8ClampedArray(base.data),
    };
    paintStream(ground, STREAM, frame, GROUND_FRAME_COUNT);
    return ground;
  });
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
