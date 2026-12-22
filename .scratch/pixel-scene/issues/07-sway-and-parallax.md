# 07: 植物微摆与鼠标视差

**What to build:** 完整场景动起来：草和树有轻微摆动，溪水持续流动，鼠标移动时画面有轻微视差偏移。

**Blocked by:** 06 植被点缀补齐成完整静态场景

**Status:** ready-for-agent

- [x] 草与树有细微摆动（用 ply2d 的摆动参数，不逐帧重绘素材）
- [x] 溪水两帧持续流动
- [x] 鼠标移动时画面产生轻微视差位移，页面快照测试能断言视差确实发生
- [x] 未引入角色、输入控制、物理或游戏引擎

## Comments

- 2026-12-22：植物微摆采用 ply2d/rig 的柔性道具摆动求解器 `stepFlexibleProps` 而不是给实体直接设 `swayX`：实读 `ply2d/scene` 源码发现烘焙成 `TurntableCache` 的单层精灵会被直接位块拷贝、**忽略 `swayX`/`swayY`**（非零摆动要求实体带 `volume` 多切片体素，且体素渲染会叠加赛璐璐明暗改变调色板，1 切片体积又会被当作无摆动）。因此 `src/scene.ts` 在 `createPixelScene` 里为每株花草丛、灌木、大树登记一个 ply2d `FlexibleProp`（`windAmplitude` 横向风力幅值：花草 1.8 / 灌木 1.5 / 大树 1.1，`freq` 1.3–1.9、`zeta` 0.45–0.55，`phase` 错开节奏），新增 `stepPlantSway(scene, time, dt)` 用随时间缓慢反向的微风驱动求解器，把 `prop.bx` 四舍五入成整数逻辑像素后写回实体 `x`；精灵缓存只在建场景时烘焙一次，不逐帧重绘素材。实测摆幅：花草约 ±1–2 像素、灌木约 ±1–2 像素（偶尔到 2）、大树约 ±1 像素，只左右轻摆不上下抖动。
- 2026-12-22：鼠标视差：`src/scene.ts` 新增 `PARALLAX_DEPTH_PX = { backdrop: 0, water: 1, plant: 2, stone: 3 }` 与 `applyPointerParallax(scene, pointerX, pointerY)`，按鼠标相对画布中心的归一化位置（-1..1，超界夹回）给各层整数逻辑像素偏移，远景天空/山丘/草地固定、溪水 1px、植被 2px、前景石头 3px，竖向视差更克制（`PARALLAX_VERTICAL_PX`：植被与石头最多 1 屏幕像素、背景和溪水不动，经 `SCENE_SQUASH` 换算回世界坐标），避免露边。`src/main.ts` 把原来的 `setInterval` 换成单个 `requestAnimationFrame` 循环：按 333ms 切换溪水两帧、每帧步进植物微摆（同时结算当前鼠标视差）后渲染上屏；监听 `pointermove` 更新归一化指针位置。
- 2026-12-22：测试与验证：`tests/scene.test.ts` 新增 2 项轻动效测试——步进 12 秒断言 7 株植物都发生整像素微摆（幅度 ≤2px、仅横向、缓存对象引用不变、渲染画面确有变化），非植物/溪水/石头保持不动；断言视差使背景 0 / 溪水 1 / 植被 2 / 石头 3 像素位移、左右反向且背景像素不变、超界输入夹回 ±1、竖向只让植被与石头移动 1 屏幕像素而背景与溪水不动。`tests/page-snapshot.test.ts` 新增 2 项页面快照测试——轮询溪水内部无遮挡窗口断言帧切换后有 >100 个像素变化；把鼠标分别移到画布左右边缘，断言最前景 `stone-02` 上的采样像素随视差右移/左移 3 像素出现、原位置不再是石头、背景天空像素保持不变。`npm run typecheck`、`npm test`（24 项）、`npm run build` 全部通过。未引入角色、输入控制、物理或游戏引擎；`ply2d/` 上游目录未改动。
