# 03: 单件闭环：一棵树从生成到上屏

**What to build:** 以定稿整图为风格参考，生成 1 棵透明背景大树的单件素材，经像素化后处理后放上场景画布、替换占位精灵，打通「单件生成 → 透明底 → 像素化 → 精灵上屏」的完整链路。这是全项目风险最高的一步，先做掉。

**Blocked by:** 02 整图草稿定风格

**Status:** ready-for-agent

- [x] 透明底方式实测确定（优先 Seedream 透明背景能力；不行则纯色底加本地抠图），结论记录在工单评论里
- [x] 以定稿整图为参考图生成 1 棵透明底大树单件，manifest 记录 prompt、模型、尺寸
- [x] 像素化处理脚本：最近邻下采样、对齐 320×180 像素网格、统一调色板量化、透明通道保留，附单元测试且通过
- [x] 浏览器画布中显示处理后的像素树精灵，取代占位精灵，遮挡与位置看起来合理

## Comments

- 2026-12-22：透明底方式实测结论：以定稿整图 `key-art-01.png` 为参考图、用 flash 模型调用本地 `byted-ark-seedream-skill` 的 `generate.js` 并传 `--background transparent`，服务端返回 HTTP 400，原因是输入 PNG（1920×1080 RGB 整图）本身不含透明像素，Seedream 透明背景编辑不接受无 alpha 的输入图。因此改用纯色底加本地抠图：以 `#FF00FF` 洋红为底色，1 次请求生成 `scene-demo/assets/original/single/tree-01-raw.png`（1024×1024 PNG，`--model flash --size 1024x1024 --output_format png --optimize false --watermark false`，未自动重试）；`ARK_API_KEY` 仅在运行时从本地 `.env` 注入进程环境变量。manifest 已追加 `tree-01` 记录（prompt、模型、尺寸、来源、处理参数）。
- 2026-12-22：像素化处理实现为纯函数库 `scene-demo/src/pixelate.ts` 与 CLI `scene-demo/scripts/process-asset.ts`（`npm run process:asset`），流程：洋红偏向 `min(r,b) - g > 0` 抠图（含封闭背景洞）→ 裁透明边 → 最近邻中心采样缩到 72×72 框内 → 中位切分调色板量化到 ≤32 色，透明像素与通道保留。`tests/pixelate.test.ts` 11 项单测通过；对 `tree-01-raw.png` 处理后产出 `scene-demo/assets/processed/tree/tree-01.png`（69×72，32 色，透明底，树干完整）。`src/scene.ts` 用 ply2d 转台缓存烘焙该精灵，锚点取底边中心，放在 `(TREE_X=-56, TREE_Y=44)` 替换占位精灵；`tests/scene.test.ts` 校验每个精灵像素在 320×180 画布上的位置与颜色。浏览器实测 `http://localhost:5173` 画布非背景像素集中在 x 70–138、y 49–120，像素树正常上屏，控制台无报错。
