import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** 包装脚本所在的 scene-demo/ 目录，默认输出路径相对它解析。 */
const SCENE_DIR = fileURLToPath(new URL("..", import.meta.url));
/** 仓库内的技能副本，闸门不读只读的 ply2d 参考目录。 */
const GATE_DIR = resolve(SCENE_DIR, "..", "tools", "sprite-stacking");
const GATE_SCRIPT = join(GATE_DIR, "scripts", "views_to_slices.py");
/** 项目内虚拟环境里的 Python；全局 Python 坏掉也不影响闸门。 */
const VENV_PYTHON = join(GATE_DIR, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
/** AI 生成的洋红底带压缩噪点，上游默认容差 28 抠不干净，闸门默认放宽。 */
const DEFAULT_BG_TOL = "60";

const USAGE = `用法：npm run check:views -- --input <四视图模型表> --name <素材名> [--out <输出目录>] [上游脚本参数...]

  --input   2x2 四视图模型表 PNG（上=TOP、右上=SIDE、左下=FRONT、右下=BACK）
  --name    素材名，决定默认输出目录 assets/checks/<素材名>/
  --out     输出目录，默认 assets/checks/<素材名>/
  其余参数（--slices、--shade、--bg-tol 等）原样转发给上游 views_to_slices.py

产出的三个文件（都在输出目录下）：
  slices.png   切片条带（运行时证据）
  check.png    检查图：四视图 + 8 角度转台 + 1:1 瓦片 + 爆炸图
  viewer.html  交互式转台页面（不入版本库）`;

interface GateOptions {
  input: string;
  name: string;
  outDir: string;
  forwarded: string[];
}

function parseArgs(argv: string[]): GateOptions | null {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(USAGE);
    return null;
  }

  let input = "";
  let name = "";
  let outDir = "";
  const forwarded: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--input" || arg === "--name" || arg === "--out") {
      const value = argv[i + 1];
      if (!value) throw new Error(`${arg} 缺少取值`);
      if (arg === "--input") input = value;
      if (arg === "--name") name = value;
      if (arg === "--out") outDir = value;
      i++;
      continue;
    }
    if (arg === "--preview" || arg === "--html") {
      throw new Error(`${arg} 由闸门命令固定为输出目录下的 check.png / viewer.html，不要再传`);
    }
    // --round 是上游唯一的布尔开关，其余都是「开关 + 取值」，成对转发即可。
    forwarded.push(arg);
    if (arg !== "--round" && argv[i + 1] !== undefined) {
      forwarded.push(argv[++i]);
    }
  }

  if (!input || !name) throw new Error("必须提供 --input 与 --name，--help 查看用法");

  return {
    input: resolve(input),
    name,
    outDir: outDir ? resolve(outDir) : resolve(SCENE_DIR, "assets", "checks", name),
    forwarded,
  };
}

function buildPythonArgs(options: GateOptions): string[] {
  const args = [
    GATE_SCRIPT,
    options.input,
    join(options.outDir, "slices.png"),
    "--preview",
    join(options.outDir, "check.png"),
    "--html",
    join(options.outDir, "viewer.html"),
    ...options.forwarded,
  ];
  // 调用方没指定背景容差时用闸门默认值，免得每次手抄一遍。
  if (!options.forwarded.includes("--bg-tol")) args.push("--bg-tol", DEFAULT_BG_TOL);
  return args;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (!options) return;

  if (!existsSync(VENV_PYTHON)) {
    throw new Error(
      `找不到项目内虚拟环境 ${VENV_PYTHON}。\n` +
        "按 tools/sprite-stacking/UPSTREAM.md 里的「重建虚拟环境」一节创建，或换一台装好依赖的机器。",
    );
  }
  if (!existsSync(options.input)) {
    throw new Error(`四视图模型表不存在：${options.input}`);
  }

  await mkdir(options.outDir, { recursive: true });

  const child = spawn(VENV_PYTHON, buildPythonArgs(options), { stdio: "inherit" });
  const code = await new Promise<number | null>((resolveExit, rejectExit) => {
    child.on("error", rejectExit);
    child.on("close", resolveExit);
  });
  // 上游脚本的非零退出码原样传出去，agent 直接拿它判定闸门失败。
  if (code !== 0) process.exitCode = code ?? 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
