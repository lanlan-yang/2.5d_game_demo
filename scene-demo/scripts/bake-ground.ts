import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { decodePng, encodePng } from "ply2d/importers/png";
import { bakeGroundFromTexture, countOpaqueColors } from "../src/town/ground-bake.ts";
import { MAP_HEIGHT, MAP_WIDTH } from "../src/town/constants.ts";

interface CliOptions {
  texture: string;
  output: string;
  tileOutput?: string;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    texture: "assets/library/ground-01/raw.png",
    output: "assets/library/ground-01/ground.png",
    tileOutput: "assets/library/ground-01/tile.png",
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case "--texture":
        options.texture = next;
        i++;
        break;
      case "--output":
        options.output = next;
        i++;
        break;
      case "--tile":
        options.tileOutput = next;
        i++;
        break;
      case "--no-tile":
        options.tileOutput = undefined;
        break;
      default:
        throw new Error(`未知参数 ${arg}`);
    }
  }
  return options;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const texture = await decodePng(new Uint8Array(await readFile(resolve(options.texture))));
  const { tile, ground } = bakeGroundFromTexture(texture);

  if (options.tileOutput) {
    const tilePath = resolve(options.tileOutput);
    await mkdir(dirname(tilePath), { recursive: true });
    await writeFile(tilePath, await encodePng(tile));
    console.log(`无缝样张 ${tile.width}x${tile.height} → ${tilePath}`);
  }

  const outputPath = resolve(options.output);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, await encodePng(ground));

  let opaque = 0;
  let transparent = 0;
  for (let i = 3; i < ground.data.length; i += 4) {
    if (ground.data[i] === 0) transparent++;
    else opaque++;
  }
  console.log(
    `地表样张 ${texture.width}x${texture.height} → 地面底图 ${ground.width}x${ground.height}` +
      `（不透明像素 ${opaque}/${ground.width * ground.height}，透明像素 ${transparent}，` +
      `颜色 ${countOpaqueColors(ground)} 种）`,
  );
  console.log(`已写入 ${outputPath}`);
  if (ground.width !== MAP_WIDTH || ground.height !== MAP_HEIGHT) {
    throw new Error(`地面底图尺寸应为 ${MAP_WIDTH}x${MAP_HEIGHT}，实际 ${ground.width}x${ground.height}`);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
