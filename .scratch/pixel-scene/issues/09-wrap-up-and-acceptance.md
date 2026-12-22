# 09: 收尾：运行说明与验收

**What to build:** 交付一份新人能照着跑通的运行说明和素材重新生成说明，核对 manifest 和全部验收标准，由研究者最终验收。

**Blocked by:** 07 植物微摆；08 石头精灵堆叠实验

**Status:** ready-for-agent

- [x] 运行说明：如何安装依赖并启动 demo、如何重新生成某张素材
- [x] manifest 完整，每张素材可追溯到 prompt、模型、尺寸
- [x] 全部自动化测试通过
- [x] 研究者验收：浏览器可打开 320×180 放大 4 倍的像素小景，含花草、树木、小溪且前后遮挡正确，溪水流动、草木微摆可见，上游 ply2d 克隆保持未改动

## Comments

- 2026-12-22：显示倍数已改为自适应（`main.ts` 的 `fitCanvas`）：窗口够大时仍是 4 倍，窗口更小会降到 3 倍等整数倍以免画面被裁切，只有连 1 倍都放不下才等比缩小。写运行说明时按「按窗口大小取不超过 4 倍的整数倍」描述。
- 2026-12-22：收尾核对。运行说明：README 的启动段按 `fitCanvas` 改成自适应倍数描述；新增「重新生成原始 AI 图（可选）」小节，补上本机 `byted-ark-seedream-skill` 的 `generate.js` 命令（`--optimize false`、参考图需 URL 或 Base64 Data URI、Key 只从 `.env` 读、每次 1 张不自动重试），并说明新图回填后要按 `process:asset` 重做像素化、必要时同步 manifest。manifest：`tests/scene.test.ts` 的 manifest completeness 用例要求 19 个素材 id 齐全、每条都带 prompt/model/size，且 `file` 与 `processedFile` 真实存在，本次全过。自动化：`npm test` 25 项、`npm run typecheck`、`npm run build` 全部通过。验收：研究者通过 4 倍截图 `.screenshots/pixel-scene-4x.png`（1280×720），1000×700 窗口下自动降到 3 倍（960×540，`.screenshots/pixel-scene-3x.png`）；上游 `ply2d/` 的 `git status` 干净，停在 0.1.1（d375859）。
- 2026-12-22（结项）：研究者看完成品后判定观感不符预期——要的是星露谷式俯视小镇，不是侧俯视带天空的小景。本票的交付内容（说明、manifest、测试、验收）保持有效并作为对照组保留；后续重绘转 `.scratch/topdown-scene/`，本票不再有新增工作。
