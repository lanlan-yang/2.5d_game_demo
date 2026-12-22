# 02: 地图骨架与相机

**What to build:** 在 `scene-demo` 里起一个新场景模块 `src/town/` 和一个独立入口页面，把 1024×576 的地图与 320×180 的逻辑画布接上 ply2d：`createScene(320, 180, { squash: 0.97 })`，相机初始落在地图中央的北岸街区，WASD 平移约 90 逻辑像素/秒、起停带阻尼、边界 clamp 在地图内、按 `camera.quantizedOrigin` 整像素对齐。地面先放一张纯色占位（真正的地面底图在 04 票），画面上只要求「一块能走的地」，不要求任何素材。旧溪边小景入口不动。

**Blocked by:** 无（spec 已定稿）

**Status:** ready-for-agent

- [x] 新增 `src/town/` 模块与独立入口页面，逻辑画布 320×180、地图 64×36 格（瓦片 16，1024×576）写成常量
- [x] `createScene` 用 `squash 0.97`，相机初始位置在地图中央，`camera.bounds` 卡住地图四边
- [x] WASD（含方向键）平移相机，速度约 90 px/s，起停带阻尼，指针离开窗口时清空按键状态
- [x] 平移按整像素对齐，快速斜向移动时画面不出现半像素抖动
- [x] 测试：世界↔屏幕换算、相机边界 clamp、斜向速度不叠加超速
- [x] `npm test`、`npm run typecheck`、`npm run build` 全绿，旧场景测试不受影响

## Comments

- 2026-12-22：骨架落地在 `scene-demo/src/town/`：`constants.ts` 写死逻辑画布 320×180、瓦片 16、地图 64×36 格（1024×576）、`TOWN_SQUASH = 0.97`；`camera.ts` 提供世界↔屏幕换算、`cameraBoundsForMap`（视野半高按 `canvasHeight / squash` 换算成世界单位）与 `stepCameraPan`；`input.ts` 接 WASD + 方向键，窗口失焦、指针离开窗口、切到别的标签页时清空按键；`scene.ts` 用 `createScene(320, 180, { squash: 0.97 })` 建场景、把 `camera.bounds` 卡在地图内并 `snap` 到地图中央，地面用纯色 + 16px 瓦片网格线 + 地图内沿两像素边界占位；`main.ts` 与 `town.html` 是独立入口，旧的 `index.html` / `src/main.ts` 未改动。
- 2026-12-22：取舍记录：① 地面比「纯色」多了瓦片网格线和边界线，因为没有素材时纯色画面按 WASD 完全看不出变化，无法肉眼验收平移和边界，04 票会整块换成烘焙底图；② 平移方向先在屏幕空间归一化再按 `1/squash` 换回世界纵向速度，所以斜向与单向都是约 90 逻辑像素/秒，不会两轴叠加到 127；③ 阻尼用 0.12 秒指数时间常数，第一帧只走满速位移的约 13%，松手后约 0.6 秒滑停；④ `vite.config.ts` 新增两个页面入口，`npm run build` 同时产出 `dist/index.html` 与 `dist/town.html`。
- 验证：新增 `tests/town-camera.test.ts`（10 条：换算、边界、约 90 px/s、斜向不叠加、起停阻尼、30 秒平移全程不越界）与 `tests/town-scene.test.ts`（4 条：画布/squash/初始相机与边界、地面铺满无兜底色、四个角落贴边时最外列/行都是边界色、亚像素平移画面逐像素一致而整像素移动才变化）。无头浏览器实测 `http://127.0.0.1:<port>/town.html`：画布 320×180、显示 1280×720，按 D 后画面变化 6760 像素，长按 D 后画布最右列出现地图边界色 `(70,88,54)`（相机停在地图右边界），按 ↑ 也正常平移，控制台无报错。`npm test` 41 条全绿（旧场景 27 条不受影响），`npm run typecheck`、`npm run build` 通过。
- 2026-12-22 两轴审查后的修正：`SCENE_SQUASH` 改名 `TOWN_SQUASH`，避免与旧溪边小景的 `SCENE_SQUASH = 0.68` 同名不同值；`worldToScreen` / `screenToWorld` / `cameraBoundsForMap` 去掉从未传过的画布尺寸参数；地图边界行在贴底边时舍入到画布外一格，收回最后一行，避免视觉上少一像素；边界断言从「最左列」扩到四个角落。「北岸街区」要等 08 票的分区排版才定得下来，本票按验收清单落在地图中央；spec 里的整页快照没有加进本票测试（本票清单只要换算、边界、斜向速度三条），入口页已用无头浏览器手工验证，如需要可以并到 10 号收尾票。

