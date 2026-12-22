import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { RgbaImage } from "ply2d";
import { carveFourViews, type FourViews } from "ply2d/importers/carve";
import { decodePng, encodePng } from "ply2d/importers/png";
import { VOXEL_BAKE_CONFIG, VOXEL_PROP_SPECS, bakeVoxelSprite } from "../src/town/voxel-bake.ts";

/** 包装脚本所在的 scene-demo/ 目录，默认输出目录相对它解析。 */
const SCENE_DIR = fileURLToPath(new URL("..", import.meta.url));

const USAGE = `用法：npm run bake:voxel -- --name <素材名> [--dir <输出目录>]

  --name   四视图小件素材名，决定体素规格（见 src/town/voxel-bake.ts 的 VOXEL_PROP_SPECS）
  --dir    四张视图所在目录，默认 assets/library/<素材名>/

读取目录里的 top.png / side.png / front.png / back.png，按共用配置雕刻成体素并烘焙成 voxel.png；
锚点统一取图片底边中心，尺寸与锚点打印在标准输出里。`;

interface CliOptions {
  name: string;
  dir?: string;
}

function parseArgs(argv: string[]): CliOptions {
  let name = "";
  let dir: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--name" || arg === "--dir") {
      const value = argv[i + 1];
      if (!value) throw new Error(`${arg} 缺少取值`);
      if (arg === "--name") name = value;
      else dir = value;
      i++;
      continue;
    }
    throw new Error(`未知参数 ${arg}，--help 查看用法`);
  }
  if (!name) throw new Error("必须提供 --name，--help 查看用法");
  return { name, dir };
}

/** 读一张透明背景的视图 PNG。 */
async function readView(path: string): Promise<RgbaImage> {
  return decodePng(new Uint8Array(await readFile(path)));
}

/** 校验四张视图尺寸与体素规格一致，避免拿错网格硬雕出变形体素。 */
function assertViewSizes(name: string, views: FourViews, size: readonly [number, number, number]): void {
  const [w, l, h] = size;
  const checks: Array<[string, RgbaImage, number, number]> = [
    ["top", views.top, w, l],
    ["side", views.side, l, h],
    ["front", views.front, w, h],
    ["back", views.back, w, h],
  ];
  for (const [label, image, expectedWidth, expectedHeight] of checks) {
    if (image.width !== expectedWidth || image.height !== expectedHeight) {
      throw new Error(
        `${name} 的 ${label}.png 是 ${image.width}x${image.height}，体素规格 ${w}x${l}x${h} 要求 ` +
          `${expectedWidth}x${expectedHeight}；先用 process:stone-views 按该尺寸拆分视图`,
      );
    }
  }
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(USAGE);
    return;
  }
  const options = parseArgs(argv);
  const spec = VOXEL_PROP_SPECS[options.name];
  if (!spec) {
    throw new Error(`没有 ${options.name} 的体素规格，可选：${Object.keys(VOXEL_PROP_SPECS).join("、")}`);
  }

  const dir = options.dir ? resolve(options.dir) : resolve(SCENE_DIR, "assets", "library", options.name);
  const [top, side, front, back] = await Promise.all([
    readView(resolve(dir, "top.png")),
    readView(resolve(dir, "side.png")),
    readView(resolve(dir, "front.png")),
    readView(resolve(dir, "back.png")),
  ]);
  const views: FourViews = { top, side, front, back };
  assertViewSizes(options.name, views, spec.size);

  const volume = carveFourViews(views, { name: options.name, ...spec.carve });
  const baked = bakeVoxelSprite(volume, VOXEL_BAKE_CONFIG);
  const outputPath = resolve(dir, "voxel.png");
  await mkdir(dir, { recursive: true });
  await writeFile(outputPath, await encodePng(baked.image));
  console.log(
    `${options.name}: 体素 ${volume.w}x${volume.l}x${volume.h} → 精灵 ${baked.image.width}x${baked.image.height}，` +
      `锚点 (${baked.anchorX}, ${baked.anchorY}) → ${outputPath}`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
