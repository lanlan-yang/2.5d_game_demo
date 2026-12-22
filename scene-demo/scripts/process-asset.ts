import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { RgbaImage } from "ply2d";
import { decodePng, encodePng } from "ply2d/importers/png";
import { opaqueBounds, pixelateFrames, rgbKey, type DownsampleMode, type RgbColor } from "../src/pixelate.ts";

interface CliOptions {
  inputs: string[];
  outputs: string[];
  key?: RgbColor;
  tolerance: number;
  downsample: DownsampleMode;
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
    inputs: [],
    outputs: [],
    tolerance: 0,
    downsample: "nearest",
    maxWidth: 72,
    maxHeight: 72,
    maxColors: 32,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case "--input":
        options.inputs.push(next);
        i++;
        break;
      case "--output":
        options.outputs.push(next);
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
      case "--downsample":
        if (next !== "nearest" && next !== "box") {
          throw new Error(`--downsample 只支持 nearest 或 box，收到 ${next}`);
        }
        options.downsample = next;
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
  if (options.inputs.length === 0 || options.outputs.length === 0) throw new Error("必须提供 --input 与 --output");
  if (options.inputs.length !== options.outputs.length) {
    throw new Error(`--input 与 --output 数量必须一致，收到 ${options.inputs.length} 个输入、${options.outputs.length} 个输出`);
  }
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
    colors.add(rgbKey(image.data[i], image.data[i + 1], image.data[i + 2]));
  }
  return colors.size;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const sources = await Promise.all(
    options.inputs.map(async (input) => decodePng(new Uint8Array(await readFile(resolve(input))))),
  );
  const frames = pixelateFrames(sources, {
    keyColor: options.key,
    keyTolerance: options.tolerance,
    downsample: options.downsample,
    maxWidth: options.maxWidth,
    maxHeight: options.maxHeight,
    maxColors: options.maxColors,
  });
  for (let i = 0; i < frames.length; i++) {
    const outputPath = resolve(options.outputs[i]);
    const result = frames[i];
    const source = sources[i];
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, await encodePng(result));

    let opaque = 0;
    for (let j = 3; j < result.data.length; j += 4) {
      if (result.data[j] !== 0) opaque++;
    }
    const bounds = opaqueBounds(result);
    console.log(`输入 ${options.inputs[i]} ${source.width}x${source.height}（非透明色 ${opaqueColorCount(source)} 种）`);
    console.log(
      `输出 ${result.width}x${result.height}（${options.downsample} 下采样，非透明像素 ${opaque}/${result.width * result.height}，` +
        `颜色 ${opaqueColorCount(result)} 种，包围盒 ${bounds ? `${bounds.x0},${bounds.y0}..${bounds.x1},${bounds.y1}` : "空"}）`,
    );
    console.log(`已写入 ${outputPath}`);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
