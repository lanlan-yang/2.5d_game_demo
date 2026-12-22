# 04: 溪水两帧流动

**What to build:** 溪水由两帧同构图的水面单件交替切换，在场景画布里以约 2–4 fps 流动起来。

**Blocked by:** 03 单件闭环：一棵树从生成到上屏

**Status:** ready-for-agent

- [x] 生成两帧同构图的溪水透明单件（以定稿整图为参考），完成像素化处理，manifest 记录两帧
- [x] 溪水按约 2–4 fps 在画布上交替显示，肉眼可见水纹流动
- [x] 两帧对不齐时按预案退回代码位移或明暗闪动方案，并在工单评论记录原因，不阻塞交付

## Comments

- 2026-12-22：两帧溪水单件生成与对齐实测：以定稿整图 `key-art-01.png` 为参考图，用 flash 模型调用本地 `byted-ark-seedream-skill` 的 `generate.js`（`--model flash --size 1024x1024 --output_format png --optimize false --watermark false`，每次 1 次请求、未自动重试，`ARK_API_KEY` 仅运行时从本地 `.env` 注入进程环境变量）。帧 A 以整图为唯一参考生成 `scene-demo/assets/original/single/water-01-raw.png`（横向蜿蜒溪流带、纯 `#FF00FF` 洋红底、相位 A）；帧 B 以整图与帧 A 两张参考图生成 `scene-demo/assets/original/single/water-02-raw.png`，prompt 只要求保持轮廓不变、把水面波光与波纹整体右移半个波纹间隔（相位 B）。实测两帧抠图后的非透明包围盒同为 x 0..1023、y 342..774（1024×433），轮廓 IoU 0.9909，重合区域内 27.67% 像素颜色差大于 30，说明同构图对齐成立，无需退回代码位移或明暗闪动预案。manifest 已追加 `water-01` 与 `water-02`（prompt、模型、尺寸、来源、`animation` 帧信息、处理参数）。
- 2026-12-22：像素化处理：新增 `pixelateFrames`（多帧共用并集包围盒裁剪、同一比例最近邻下采样、同一调色板量化，避免交替时轮廓与配色漂移），CLI `scripts/process-asset.ts` 支持多组 `--input`/`--output`。实际命令：`npm run process:asset -- --input assets/original/single/water-01-raw.png --input assets/original/single/water-02-raw.png --output assets/processed/water/water-01.png --output assets/processed/water/water-02.png --key ff00ff --tolerance 0 --max-width 180 --max-height 180 --max-colors 32`。两帧输出均为 180×76 透明精灵（非透明像素 7621 / 7554，颜色 32 / 31 种，包围盒同为 0,0..179,75）；`tests/pixelate.test.ts` 补充了共用裁剪框、尺寸一致与共享调色板的单元测试。
- 2026-12-22：场景与动效：`src/scene.ts` 新增 `createPixelScene(treeSprite, waterFrames)` 溪水帧实体 `water-01`/`water-02`、`setWaterFrame(scene, frameIndex)` 切换可见帧、`WATER_FRAME_INTERVAL_MS = 333`（约 3 fps，在 2–4 fps 范围内）；溪水世界坐标 `WATER_X = 70`、`WATER_Y = 122`，锚点底边中心，按 1:1 逻辑像素落在画布 (140,98)..(319,173)，避开左侧大树。`src/main.ts` 用 `setInterval` 每 333ms 交替两帧并重绘逻辑画布。`npm run typecheck` 与 `npm test`（17 项）全部通过。浏览器验证：`#scene` 逻辑尺寸 320×180、显示尺寸 1280×720；连续观测 6 次切换间隔 318–336ms，每次恰有 6288 个像素在溪水区域内变化且只在两帧间交替，树与背景零变化，控制台无报错。
