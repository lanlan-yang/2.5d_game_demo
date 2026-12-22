import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { RgbaImage } from "ply2d";
import { decodePng, encodePng } from "ply2d/importers/png";
import {
  cropToBounds,
  downsampleNearest,
  opaqueBounds,
  quantizeColors,
  removeSolidBackground,
  type RgbColor,
} from "../src/pixelate.ts";

/** 包装脚本所在的 scene-demo/ 目录，默认输出目录相对它解析。 */
const SCENE_DIR = fileURLToPath(new URL("..", import.meta.url));

/** 2x2 四视图模型表里每个格子的视图角色，按阅读顺序排列。 */
const VIEW_ORDER = ["top", "side", "front", "back"] as const;

type ViewName = (typeof VIEW_ORDER)[number];

interface CliOptions {
  input: string;
  name: string;
  outputDir?: string;
  width: number;
  depth: number;
  height: number;
  key: RgbColor;
  tolerance: number;
  maxColors: number;
}

function parseRgb(hex: string): RgbColor {
  const value = hex.replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(value)) throw new Error(`--key 需要 6 位十六进制颜色，收到 ${hex}`);
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16),
  };
}

function parseSize(value: string): { width: number; depth: number; height: number } {
  const parts = value.split("x").map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isInteger(part) || part < 1)) {
    throw new Error(`--size 需要三个正整数（宽x深x高），收到 ${value}`);
  }
  return { width: parts[0], depth: parts[1], height: parts[2] };
}

function parseArgs(argv: string[]): CliOptions {
  const options: Partial<CliOptions> & { tolerance?: number; maxColors?: number } = {
    tolerance: 48,
    maxColors: 32,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case "--input":
        options.input = next;
        i++;
        break;
      case "--name":
        options.name = next;
        i++;
        break;
      case "--output-dir":
        options.outputDir = next;
        i++;
        break;
      case "--size":
        Object.assign(options, parseSize(next));
        i++;
        break;
      case "--key":
        options.key = parseRgb(next);
        i++;
        break;
      case "--tolerance":
        options.tolerance = Number(next);
        i++;
        break;
      case "--max-colors":
        options.maxColors = Number(next);
        i++;
        break;
      default:
        throw new Error(`未知参数 ${arg}`);
    }
  }
  if (!options.input || !options.name) {
    throw new Error("必须提供 --input 与 --name");
  }
  if (!options.width || !options.depth || !options.height || !options.key) {
    throw new Error("必须提供 --size 与 --key");
  }
  if (!Number.isFinite(options.tolerance) || !Number.isInteger(options.maxColors)) {
    throw new Error("数值参数不合法");
  }
  return options as CliOptions;
}

/** 从整张模型表里切出一个矩形区域，保留原像素。 */
function subImage(image: RgbaImage, x0: number, y0: number, width: number, height: number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = ((y0 + y) * image.width + x0 + x) * 4;
      const dst = (y * width + x) * 4;
      data[dst] = image.data[src];
      data[dst + 1] = image.data[src + 1];
      data[dst + 2] = image.data[src + 2];
      data[dst + 3] = image.data[src + 3];
    }
  }
  return { width, height, data };
}

/** 每个视图在雕刻时占用的体素尺寸：俯视图是宽x深，侧视图是深x高，前后视图是宽x高。 */
function targetSizeFor(view: ViewName, { width, depth, height }: CliOptions): { width: number; height: number } {
  if (view === "top") return { width, height: depth };
  if (view === "side") return { width: depth, height };
  return { width, height };
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const source = await decodePng(new Uint8Array(await readFile(resolve(options.input))));
  if (source.width % 2 !== 0 || source.height % 2 !== 0) {
    throw new Error(`2x2 模型表宽高必须是偶数，收到 ${source.width}x${source.height}`);
  }

  // 先在整张表上抠掉纯洋红底，再统一量化：透明像素不参与调色板，四个视图共用同一套颜色。
  const raw = { width: source.width, height: source.height, data: new Uint8ClampedArray(source.data) };
  const keyedSheet = removeSolidBackground(raw, options.key, options.tolerance);
  const quantized = quantizeColors(keyedSheet, options.maxColors);

  const cellWidth = quantized.width / 2;
  const cellHeight = quantized.height / 2;
  // 输出目录默认就是这件素材在素材库里的目录，文件名按约定固定为 <视图>.png。
  const outputDir = options.outputDir ? resolve(options.outputDir) : resolve(SCENE_DIR, "assets", "library", options.name);
  await mkdir(outputDir, { recursive: true });

  for (let index = 0; index < VIEW_ORDER.length; index++) {
    const view = VIEW_ORDER[index];
    const col = index % 2;
    const row = Math.floor(index / 2);
    const cell = subImage(quantized, col * cellWidth, row * cellHeight, cellWidth, cellHeight);
    const bounds = opaqueBounds(cell);
    if (!bounds) throw new Error(`${view} 视图里没有不透明像素`);
    const cropped = cropToBounds(cell, bounds);
    const target = targetSizeFor(view, options);
    const processed = downsampleNearest(cropped, target.width, target.height);
    const outputPath = resolve(outputDir, `${view}.png`);
    await writeFile(outputPath, await encodePng(processed));
    console.log(
      `${view}: 原图格子 ${cellWidth}x${cellHeight}，包围盒 ${cropped.width}x${cropped.height} ` +
        `→ 输出 ${processed.width}x${processed.height} → ${outputPath}`,
    );
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
