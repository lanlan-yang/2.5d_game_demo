import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { RgbaImage } from "ply2d";
import { encodePng } from "ply2d/importers/png";

/** scene-demo/ 目录，命令行相对它解析。 */
const SCENE_DIR = fileURLToPath(new URL("..", import.meta.url));

/** 64×64 的确定性噪点图：模拟 AI 原图的颗粒，好让最近邻与区域平均拉开差距。 */
function grainyImage(): RgbaImage {
  const data = new Uint8ClampedArray(64 * 64 * 4);
  for (let i = 0; i < 64 * 64; i++) {
    data[i * 4] = (i * 37) % 256;
    data[i * 4 + 1] = (i * 91) % 256;
    data[i * 4 + 2] = (i * 13) % 256;
    data[i * 4 + 3] = 255;
  }
  return { width: 64, height: 64, data };
}

interface RunResult {
  code: number | null;
  output: string;
}

/** 直接 spawn 像素化命令，只看它对外暴露的退出码和输出。 */
function runProcessAsset(args: string[]): Promise<RunResult> {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(process.execPath, [join(SCENE_DIR, "scripts", "process-asset.ts"), ...args], {
      cwd: SCENE_DIR,
    });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.on("error", rejectRun);
    child.on("close", (code) => resolveRun({ code, output }));
  });
}

describe("process:asset 命令行", () => {
  it("同一输入跑两次 box 降采样，输出逐字节一致", { timeout: 60_000 }, async () => {
    const workDir = await mkdtemp(join(tmpdir(), "process-asset-box-"));
    try {
      const input = join(workDir, "raw.png");
      await writeFile(input, await encodePng(grainyImage()));
      const args = ["--input", input, "--max-width", "16", "--max-height", "16", "--max-colors", "32", "--downsample", "box"];

      const first = join(workDir, "box-1.png");
      const second = join(workDir, "box-2.png");
      const firstRun = await runProcessAsset([...args, "--output", first]);
      const secondRun = await runProcessAsset([...args, "--output", second]);

      expect(firstRun.code, firstRun.output).toBe(0);
      expect(secondRun.code, secondRun.output).toBe(0);
      expect(Buffer.compare(await readFile(first), await readFile(second)), "两次 box 输出必须一致").toBe(0);
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  it("box 与最近邻的输出像素不同，确认 --downsample 真的生效", { timeout: 60_000 }, async () => {
    const workDir = await mkdtemp(join(tmpdir(), "process-asset-compare-"));
    try {
      const input = join(workDir, "raw.png");
      await writeFile(input, await encodePng(grainyImage()));
      const args = ["--input", input, "--max-width", "16", "--max-height", "16", "--max-colors", "32"];

      const nearest = join(workDir, "nearest.png");
      const box = join(workDir, "box.png");
      expect((await runProcessAsset([...args, "--output", nearest])).code).toBe(0);
      expect((await runProcessAsset([...args, "--output", box, "--downsample", "box"])).code).toBe(0);

      expect(Buffer.compare(await readFile(nearest), await readFile(box))).not.toBe(0);
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  it("不认识的降采样方式直接以非零退出码失败", { timeout: 60_000 }, async () => {
    const workDir = await mkdtemp(join(tmpdir(), "process-asset-bad-mode-"));
    try {
      const input = join(workDir, "raw.png");
      await writeFile(input, await encodePng(grainyImage()));

      const result = await runProcessAsset([
        "--input",
        input,
        "--output",
        join(workDir, "out.png"),
        "--downsample",
        "bilinear",
      ]);

      expect(result.code).not.toBe(0);
      expect(result.output).toContain("nearest");
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });
});
