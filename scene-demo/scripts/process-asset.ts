import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { RgbaImage } from "ply2d";
import { decodePng, encodePng } from "ply2d/importers/png";
import { opaqueBounds, pixelateSprite, type RgbColor } from "../src/pixelate.ts";

interface CliOptions {
  input: string;
  output: string;
  key?: RgbColor;
  tolerance: number;
  maxWidth: number;
  maxHeight: number;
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

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    input: "",
    output: "",
    tolerance: 0,
    maxWidth: 72,
    maxHeight: 72,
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
      case "--output":
        options.output = next;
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
      case "--max-width":
        options.maxWidth = Number(next);
        i++;
        break;
      case "--max-height":
        options.maxHeight = Number(next);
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
  if (!options.input || !options.output) throw new Error("必须提供 --input 与 --output");
  if (!Number.isFinite(options.tolerance) || !Number.isInteger(options.maxWidth) ||
    !Number.isInteger(options.maxHeight) || !Number.isInteger(options.maxColors)) {
    throw new Error("数值参数不合法");
  }
  return options;
}

function opaqueColorCount(image: RgbaImage): number {
  const colors = new Set<number>();
  for (let i = 0; i < image.data.length; i += 4) {
    if (image.data[i + 3] === 0) continue;
    colors.add((image.data[i] << 16) | (image.data[i + 1] << 8) | image.data[i + 2]);
  }
  return colors.size;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const inputPath = resolve(options.input);
  const outputPath = resolve(options.output);
  const source = await decodePng(new Uint8Array(await readFile(inputPath)));
  const result = pixelateSprite(source, {
    keyColor: options.key,
    keyTolerance: options.tolerance,
    maxWidth: options.maxWidth,
    maxHeight: options.maxHeight,
    maxColors: options.maxColors,
  });
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, await encodePng(result));

  let opaque = 0;
  for (let i = 3; i < result.data.length; i += 4) {
    if (result.data[i] !== 0) opaque++;
  }
  const bounds = opaqueBounds(result);
  console.log(`输入 ${source.width}x${source.height}（非透明色 ${opaqueColorCount(source)} 种）`);
  console.log(
    `输出 ${result.width}x${result.height}（非透明像素 ${opaque}/${result.width * result.height}，` +
      `颜色 ${opaqueColorCount(result)} 种，包围盒 ${bounds ? `${bounds.x0},${bounds.y0}..${bounds.x1},${bounds.y1}` : "空"}）`,
  );
  console.log(`已写入 ${outputPath}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
