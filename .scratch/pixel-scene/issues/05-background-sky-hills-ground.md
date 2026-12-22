# 05: 环境底图：天空、远景山丘、草地

**What to build:** 天空、远景山丘、草地地面 3 个环境单件生成并像素化，按前后层次垫在树和溪水后面，场景初步有了背景。

**Blocked by:** 03 单件闭环：一棵树从生成到上屏

**Status:** ready-for-agent

- [x] 3 个环境单件以定稿整图为参考生成并完成像素化，manifest 记录；需要透明的地方保留透明通道
- [x] 画布中天空在最底层，远景山丘居中，草地在地面，三者都位于树精灵之后
- [x] 仍保持 320×180 逻辑画布 4 倍放大显示

## Comments

- 2026-12-22：3 个环境单件生成：以定稿整图 `key-art-01.png` 为参考图，用 flash 模型调用本地 `byted-ark-seedream-skill` 的 `generate.js`（`--model flash --size 1920x1080 --output_format png --optimize false --watermark false --offline-models`，每次请求只出 1 张、未自动重试，`ARK_API_KEY` 仅运行时从本地 `.env` 注入进程环境变量），产出 `scene-demo/assets/original/single/sky-01-raw.png`、`hills-01-raw.png`、`grass-01-raw.png`。草地首版 raw 的草坡线偏低，像素化后只有 320×66，溪水上半段会压在山丘上；因此用同一参考图与更高草坡线的 prompt 重新生成了 1 次草地（草地共 2 次请求，每次仍只出 1 张），最终 raw 的草地占画面下方约三分之二。manifest 已追加 `sky-01`、`hills-01`、`grass-01`（prompt、模型、尺寸、来源、处理参数）。
- 2026-12-22：像素化处理：`sky-01` 无需抠图，最近邻缩到 `320×180`、32 色、全不透明；`hills-01` 用洋红键控 `--key ff00ff --tolerance 48`，裁透明边后缩到 `320×56`、32 色，山脊线以上保留透明通道；`grass-01` 同样洋红键控 `--tolerance 48`，输出 `320×118`、32 色，草坡线以上保留透明通道。三个处理结果写入 `scene-demo/assets/processed/sky/sky-01.png`、`hills/hills-01.png`、`grass/grass-01.png`。
- 2026-12-22：场景合成：`src/scene.ts` 新增 `EnvironmentSprites`、`SCENE_SQUASH`、`HILLS_BOTTOM_Y = 90`，`createSpriteCache` 支持可选锚点（背景层用左上角锚点），并通过屏幕坐标到世界坐标换算把三层底图放在负世界 y 处，使深度顺序为天空 → 远景山丘 → 草地 → 树（y=44）→ 溪水（y=122）；山丘屏幕 top=35、底边 90，下半段被草地（top=62，底边对齐画布底部 179）遮住。`src/main.ts` 加载 3 张处理后的环境精灵传入 `createPixelScene`，逻辑画布仍为 320×180、显示尺寸 1280×720（4 倍）。
- 2026-12-22：验证：`tests/scene.test.ts` 新增环境素材尺寸/透明通道/≤32 色断言、天空→山丘→草地→树→溪水的整幅期望画面逐像素对比与深度顺序断言；`npm run typecheck`、`npm test`（18 项）、`npm run build` 全部通过。浏览器实测 `#scene` 原生 320×180、CSS 1280×720，控制台无 error；`getImageData` 采样 (5,5) 浅蓝天空、(100,90) 深色树冠、(160,140) 绿色草地、(220,130) 浅蓝溪水，跨区域对比确认画面不重复。无头浏览器窗口视口仅 376×622，元素截图出现拼接重复伪影，另以本地渲染 PNG 对照确认实际画面为完整的单幅场景。
