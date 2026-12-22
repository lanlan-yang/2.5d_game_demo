# 06: 植被点缀补齐成完整静态场景

**What to build:** 补齐剩余植被与点缀（大树 2、灌木 1、花草丛 3、石头 2），与天空、远山、草地、溪水、已生成的树组装成一幅完整的静态俯视 3/4 清晨溪流小景，前后遮挡顺序正确：天空 → 远景 → 草地 → 溪水 → 花草 → 树 → 前景石头。页面级快照测试同时落地。

**Blocked by:** 04 溪水两帧流动；05 环境底图：天空、远景山丘、草地

**Status:** ready-for-agent

- [x] 8 个剩余单件（大树 2、灌木 1、花草丛 3、石头 2）以定稿整图为参考生成、完成像素化并记录 manifest
- [x] 约 12 个精灵按固定坐标与完整遮挡顺序排好，画面是完整的小景：花草、树木、小溪齐备且层次分明
- [x] 页面快照测试通过：无头浏览器打开页面，断言画布存在且尺寸正确、画面非空并包含预期主色
- [x] 每张素材都能在 manifest 查到 prompt、模型、尺寸

## Comments

- 2026-12-22：8 个剩余单件生成：以定稿整图 `key-art-01.png` 为参考图，用 flash 模型调用本地 `byted-ark-seedream-skill` 的 `generate.js`（`--model flash --size 1024x1024 --output_format png --optimize false --watermark false --offline-models`，每次请求只出 1 张、未自动重试，`ARK_API_KEY` 仅运行时从本地 `.env` 注入进程环境变量），产出 `tree-02-raw.png`、`tree-03-raw.png`、`bush-01-raw.png`、`clump-01/02/03-raw.png`、`stone-01/02-raw.png`，均保存到 `scene-demo/assets/original/single/`。manifest 已追加 8 条记录（prompt、模型、尺寸、来源、处理参数）；`stone-02` 后续可在工单 08 用于精灵堆叠实验。
- 2026-12-22：像素化处理：8 张单件统一用洋红键控 `--key ff00ff --tolerance 48`、最近邻下采样、裁透明边、量化到 ≤32 色，输出到 `assets/processed/`：`tree-02` 44×52、`tree-03` 28×56、`bush-01` 32×23、`clump-01` 28×17、`clump-02` 28×22、`clump-03` 28×15、`stone-01` 28×18、`stone-02` 32×16，均保留透明通道。
- 2026-12-22：完整静态场景排版：`src/scene.ts` 改为 `createPixelScene(sprites: SceneSprites)`，用屏幕底边中心坐标固定摆位并换算到 ply2d 世界坐标；`src/main.ts` 加载全部处理后的精灵。遮挡顺序按世界 y 从小到大：天空 → 远景山丘 → 草地 → 溪水（底边 y=136）→ 花草丛（140/142/144）→ 灌木（147）→ 树（148/166/168）→ 前景石头（174/178），共 14 个精灵实体（溪水两帧占两个实体）。三棵大树覆盖溪水前景，石头位于最前，画面花草、树木、小溪齐备。
- 2026-12-22：测试与验证：新增 `tests/page-snapshot.test.ts`，用 Vite 开发服务器 + `playwright-core`（优先本机 Chrome/Edge）无头打开页面，断言 `#scene` 原生 320×180、显示 1280×720、全画布非空（57600 不透明像素）、颜色数 >50 且浅蓝/绿色/棕色/亮色主色像素数量达标、控制台无报错；`tests/scene.test.ts` 更新为完整 14 精灵的逐像素期望合成对比，并新增素材尺寸/透明通道/≤32 色和 manifest 完整性（prompt/model/size/文件存在）断言。`index.html` 增加空 favicon 避免 404 干扰。`npm run typecheck`、`npm test`（20 项）、`npm run build` 全部通过；本地渲染预览确认天空、远山、草地、溪水、花草、灌木、三棵树与两块前景石头层次清晰。
