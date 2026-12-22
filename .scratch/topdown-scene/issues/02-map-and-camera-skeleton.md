# 02: 地图骨架与相机

**What to build:** 在 `scene-demo` 里起一个新场景模块 `src/town/` 和一个独立入口页面，把 1024×576 的地图与 320×180 的逻辑画布接上 ply2d：`createScene(320, 180, { squash: 0.97 })`，相机初始落在地图中央的北岸街区，WASD 平移约 90 逻辑像素/秒、起停带阻尼、边界 clamp 在地图内、按 `camera.quantizedOrigin` 整像素对齐。地面先放一张纯色占位（真正的地面底图在 04 票），画面上只要求「一块能走的地」，不要求任何素材。旧溪边小景入口不动。

**Blocked by:** 无（spec 已定稿）

**Status:** ready-for-agent

- [ ] 新增 `src/town/` 模块与独立入口页面，逻辑画布 320×180、地图 64×36 格（瓦片 16，1024×576）写成常量
- [ ] `createScene` 用 `squash 0.97`，相机初始位置在地图中央，`camera.bounds` 卡住地图四边
- [ ] WASD（含方向键）平移相机，速度约 90 px/s，起停带阻尼，指针离开窗口时清空按键状态
- [ ] 平移按整像素对齐，快速斜向移动时画面不出现半像素抖动
- [ ] 测试：世界↔屏幕换算、相机边界 clamp、斜向速度不叠加超速
- [ ] `npm test`、`npm run typecheck`、`npm run build` 全绿，旧场景测试不受影响
