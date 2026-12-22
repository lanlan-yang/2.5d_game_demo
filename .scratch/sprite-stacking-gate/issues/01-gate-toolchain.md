# 01: 四视图闸门工具链落地

**What to build:** 把上游 `sprite-stacking` 技能变成项目里随时能跑的堆叠闸门：技能脚本复制进仓库并固定版本，Python 依赖装在项目内虚拟环境，提供一条 npm 命令生成切片条带和检查图；同时把「为什么做闸门、为什么复制技能、为什么检查图入库」写成 ADR，并在术语表补上「四视图模型表」「堆叠闸门」。完成后，任何人或 agent 都能用同一条命令对四视图模型表做切片前检查，不依赖只读的 `ply2d` 参考目录。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] 上游技能包复制到仓库内固定工具目录，记录上游 commit（`d375859`）与 MIT 许可证，`ply2d` 参考目录保持未修改
- [x] 项目内虚拟环境与依赖清单就绪（Pillow、NumPy），现有全局 NumPy 损坏不再阻塞闸门
- [x] `npm run check:views` 可用：解析项目内 Python、转发参数、创建输出目录、非零退出码原样传出
- [x] 检查产物按素材归档到检查目录（默认 `assets/checks/<素材名>/`，真实产物留给 02 验收）；交互式转台页面加入忽略规则，不进入版本库
- [x] 自动化测试覆盖命令行接缝：虚拟环境存在时用现有石头四视图模型表在临时目录跑通，断言切片条带与检查图结构正确；不存在的输入返回非零退出；虚拟环境缺失时整组跳过
- [x] 新增闸门 ADR，并在 `GLOSSARY.md` 增加「四视图模型表」「堆叠闸门」
- [x] 建立 `.scratch/topdown-scene/` 的 `needs-triage` backlog 条目，记录 01–10 完成后重绘星露谷式俯视场景
- [x] `npm run typecheck`、`npm test`、`npm run build` 通过

## Comments

2026-12-22 落地完成，留给 02 验收的上下文：

- 技能副本在 `tools/sprite-stacking/`（整包 + `LICENSE` + `UPSTREAM.md` 记录上游 commit `d375859` / tag 0.1.1），`ply2d/` 未改动。虚拟环境在该目录 `.venv/`，依赖钉在 `requirements.txt`（Pillow 13.0.0、NumPy 2.5.5）。
- 包装命令是 `scene-demo/scripts/check-views.ts`：自己认 `--input/--name/--out`，其余参数原样转发；产物固定为 `<out>/slices.png`、`check.png`、`viewer.html`；上游非零退出码原样传出。
- 一个实测坑：石头模型表的洋红底带压缩噪点，上游默认 `--bg-tol 28` 只能抠掉 0.0014% 的背景，会报 “Found 1 drawings”。闸门把不传 `--bg-tol` 时的默认值放宽到 60，石头表在 60 下能正常拆出四个视图。
- 02 跑真实验收时同样需要 `--slices 36 --bg-tol 60`（或依赖默认 bg-tol），并把 `slices.png` / `check.png` 归档到 `assets/checks/stone-03/`；`viewer.html` 已被 `scene-demo/.gitignore` 排除。
- 上游脚本对四视图比例不一致只打 warning 不失败（石头表报 “TOP length vs SIDE length disagree by 19%”），所以闸门的判定必须靠人看 `check.png`，看退出码不够。
- `.scratch/topdown-scene/issues/01-redraw-topdown-stardew-like-scene.md` 已存在且状态是 `needs-triage`，本条无需新建。
