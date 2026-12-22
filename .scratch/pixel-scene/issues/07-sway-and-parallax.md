# 07: 植物微摆与鼠标视差

**What to build:** 完整场景动起来：草和树有轻微摆动，溪水持续流动，鼠标移动时画面有轻微视差偏移。

**Blocked by:** 06 植被点缀补齐成完整静态场景

**Status:** ready-for-agent

- [x] 草与树有细微摆动（用 ply2d 的摆动参数，不逐帧重绘素材）
- [x] 溪水两帧持续流动
- [x] ~~鼠标移动时画面产生轻微视差位移，页面快照测试能断言视差确实发生~~（已按 2026-12-22 的决定移除鼠标视差，见评论区）
- [x] 未引入角色、输入控制、物理或游戏引擎

## Comments

- 2026-12-22：植物微摆采用 ply2d/rig 的柔性道具摆动求解器 `stepFlexibleProps` 而不是给实体直接设 `swayX`：实读 `ply2d/scene` 源码发现烘焙成 `TurntableCache` 的单层精灵会被直接位块拷贝、**忽略 `swayX`/`swayY`**（非零摆动要求实体带 `volume` 多切片体素，且体素渲染会叠加赛璐璐明暗改变调色板，1 切片体积又会被当作无摆动）。因此 `src/scene.ts` 在 `createPixelScene` 里为每株花草丛、灌木、大树登记一个 ply2d `FlexibleProp`（`windAmplitude` 横向风力幅值：花草 1.8 / 灌木 1.5 / 大树 1.1，`freq` 1.3–1.9、`zeta` 0.45–0.55，`phase` 错开节奏），新增 `stepPlantSway(scene, time, dt)` 用随时间缓慢反向的微风驱动求解器，把 `prop.bx` 四舍五入成整数逻辑像素后写回实体 `x`；精灵缓存只在建场景时烘焙一次，不逐帧重绘素材。实测摆幅：花草约 ±1–2 像素、灌木约 ±1–2 像素（偶尔到 2）、大树约 ±1 像素，只左右轻摆不上下抖动。
- 2026-12-22：鼠标视差：`src/scene.ts` 新增 `PARALLAX_DEPTH_PX = { backdrop: 0, water: 1, plant: 2, stone: 3 }` 与 `applyPointerParallax(scene, pointerX, pointerY)`，按鼠标相对画布中心的归一化位置（-1..1，超界夹回）给各层整数逻辑像素偏移，远景天空/山丘/草地固定、溪水 1px、植被 2px、前景石头 3px，竖向视差更克制（`PARALLAX_VERTICAL_PX`：植被与石头最多 1 屏幕像素、背景和溪水不动，经 `SCENE_SQUASH` 换算回世界坐标），避免露边。`src/main.ts` 把原来的 `setInterval` 换成单个 `requestAnimationFrame` 循环：按 333ms 切换溪水两帧、每帧步进植物微摆（同时结算当前鼠标视差）后渲染上屏；监听 `pointermove` 更新归一化指针位置。
- 2026-12-22：测试与验证：`tests/scene.test.ts` 新增 2 项轻动效测试——步进 12 秒断言 7 株植物都发生整像素微摆（幅度 ≤2px、仅横向、缓存对象引用不变、渲染画面确有变化），非植物/溪水/石头保持不动；断言视差使背景 0 / 溪水 1 / 植被 2 / 石头 3 像素位移、左右反向且背景像素不变、超界输入夹回 ±1、竖向只让植被与石头移动 1 屏幕像素而背景与溪水不动。`tests/page-snapshot.test.ts` 新增 2 项页面快照测试——轮询溪水内部无遮挡窗口断言帧切换后有 >100 个像素变化；把鼠标分别移到画布左右边缘，断言最前景 `stone-02` 上的采样像素随视差右移/左移 3 像素出现、原位置不再是石头、背景天空像素保持不变。`npm run typecheck`、`npm test`（24 项）、`npm run build` 全部通过。未引入角色、输入控制、物理或游戏引擎；`ply2d/` 上游目录未改动。
- 2026-12-22（第二次修正，来自验收时实际看画面）：又发现三处观感问题并已处理。① 溪流两端是素材被裁直的竖直硬切口（读 `water-01.png` 轮廓：x=0 处竖切高 39px、x=179 处竖切高 43px），左端悬在草地中央、右端离画布右边缘 10px，看起来像一块蓝色斜条贴上去；改法是横贯画面：`WATER_PLACEMENT.screenX` 由 220 改到 240 让右端伸出画布外，再用 `mirrorSprite` 生成每帧的横向镜像副本（id 加 `b` 后缀，如 `water-01b`）接在原帧左边缘，镜像副本左端落在画布外，于是溪流两端都不出现切头；`setWaterFrame` 改为按 id 前两位解析帧序号、同帧的原件与镜像副本一起显隐。代价是画面中线处呈左右镜像对称，视觉上读作溪流拐弯，若日后重新生成带自然端头的溪水素材可去掉镜像。② 树冠摆幅由 1px 提到 2px（`TREE_SWAY.maxBendPx`），与花草的可见度对齐，树干仍靠 `swayPow 2.4` 保持不动。③ 小窗口裁切：`main.ts` 新增 `fitCanvas`，按窗口大小取不超过 4 倍的整数显示倍数（放不下再降档、连 1 倍都不够才等比缩小），并监听 `resize`；1024×700 下画布 960×540、页面不再出滚动条。测试同步：静态帧期望画面加进镜像溪流、溪水帧测试改为断言两帧各自的原件与镜像副本显隐、新增「溪流两端延伸到画布外」断言（左右边缘各有 >10 行水面像素）、`STILL_IDS` 与视差分组补上 `water-01b`/`water-02b`。`npm run typecheck`、`npm test`（25 项）、`npm run build` 通过。
- 2026-12-22（移除鼠标视差）：研究者实际移动鼠标后反馈「整张素材都在动」。原因：视差是给每层整体加整数像素位移，花草树 2px、石头 3px、背景与溪水 0，落在整张精灵上读作「精灵在草地上滑」，而不是镜头在动——真镜头平移会同时改变遮挡边缘、透视与明暗，这里一样都没有，加上各层速度不同、整像素跳变，反而强化了「物体自己在动」。为定夺做法，做了一个一次性原型（`prototype-parallax.html` + `src/prototype-parallax.ts`，已删）在同一场景上并列 5 种方案：A 分层平移（当时现状）、B 只让远景动、C 整块画面统一 1px、D 关掉视差、E 只在边缘轻微发生。研究者选定 **D**，于是：`scene.ts` 删除 `PARALLAX_DEPTH_PX`、`PARALLAX_VERTICAL_PX`、`applyPointerParallax`、`applyMotionOffsets`、`clampPointer` 与层概念，动效状态收敛成 `plantSways: WeakMap<Scene, PlantSway[]>`（只存微摆植物）；`main.ts` 去掉 `pointermove` 监听；`tests/scene.test.ts` 与 `tests/page-snapshot.test.ts` 删除视差相关测试与随之无用的辅助函数（`captureCanvas`、`readPixel`、`waitForRenderedFrame`）。`spec.md` 的用户故事 13、动效决定与测试接缝 2 同步改为「不做鼠标视差」。纵深只靠遮挡顺序与素材分层。`npm run typecheck`、`npm test`（23 项）、`npm run build` 通过。
- 2026-12-22（第一次修正，覆盖上面三条中关于摆动形态与溪水视差的描述）：实际看画面后发现两处偏差——植物微摆做成了整张精灵左右平移（整株花草像被平移，不自然），溪水也跟着鼠标视差滑动让河面看起来在晃。已改为**根部固定、越往上横向弯曲越大**的微摆：每株植物建场景时生成 17 帧预烘焙弯曲帧（0 号帧竖直，其余帧把顶部弯曲量从 0 均匀分到 ±`maxBendPx`，按 `swayPow` 让根部不动；花草/灌木 `maxBendPx` 2px、`swayPow` 1.8，大树 1px、`swayPow` 2.4 稳住树干只晃树冠），`stepFlexibleProps` 仍算相位与弯曲量，`stepPlantSway` 把弯曲量量化到最接近的弯曲帧并用实体 `yaw` 选帧，不改实体 `x/y`、不逐帧重绘；缓存仍只按需烘焙。溪水退出鼠标视差：`PARALLAX_DEPTH_PX.water` 改为 0（横向也不动），天空/山丘/草地/溪水都固定，花草树 2px、前景石头 3px，竖向仍只有植被与石头最多 1 像素。测试同步改为断言 7 株植物 `x/y` 不变、缓存复用、弯曲帧至少切换 3 次、`clump-01` 根部采样像素固定而上部像素变化；视差断言溪水位移 0 且鼠标移动前后无遮挡水面窗口像素完全一致。`npm run typecheck`、`npm test`（24 项）通过。
