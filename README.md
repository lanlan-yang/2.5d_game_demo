# ply2d 像素场景研究

用 AI 文生图生成像素素材，再用 ply2d 的场景合成能力摆成一屏 320×180 的像素小景：清晨柔和绿意的溪流、草地、花草和树木，在浏览器里按 4 倍放大显示。第二块前景石头另外做了一次**精灵堆叠**实验：用顶、侧、前、后四视图雕刻成体素，再烘焙成普通精灵放进场景。`ply2d/` 目录是上游仓库的克隆，只作参考源码，不在其中改动。

场景 demo 工程在 `scene-demo/` 下，使用 Vite + TypeScript，依赖从 npm 安装的 `ply2d@0.1.1`。

## 环境要求

- Node.js 22.18 及以上（推荐 24，本项目在 v24.20.0 验证过）
- npm
- 跑页面快照测试需要本机装有 Chrome 或 Edge（`playwright-core` 会优先用本机浏览器，不额外下载）
- 只有跑四视图堆叠闸门才需要 Python 3.12：依赖装在仓库内 `tools/sprite-stacking/.venv/`，没装时 `npm test` 会跳过闸门测试，其余功能不受影响

## 启动 demo

```bash
cd scene-demo
npm install
npm run dev
```

打开终端里打印的地址（默认是 <http://localhost:5173/>），页面中央就是 320×180 逻辑画布放大后的像素场景。显示倍数按窗口大小取不超过 4 倍的整数倍：窗口够大时是 4 倍（1280×720），窗口更小时降到 3 倍等整数倍以免画面被裁切，只有连 1 倍都放不下才等比缩小。溪水会持续在两帧之间切换流动。

> 逻辑画布：场景的基准像素分辨率 320×180，所有素材尺寸和摆位都按它计算，显示时再整体放大，保证像素边缘锐利不发虚。

俯视小镇是第二个独立入口，打开 <http://localhost:5173/town.html>：逻辑画布 320×180 当**相机**取景框，下面是一张 64×36 格（瓦片 16 像素，1024×576）的**地图**，用 WASD 或方向键平移，相机边界卡在地图内，初始落在东岸北部主街。地面是四帧烘焙好的**地面底图**：草地、石板主街、土路、溪流与岸线全部由 `src/town/ground-paint.ts` 按 `src/town/ground-layout.ts` 的坐标程序化画出，只有水面波纹逐帧移动；13 件素材按 `src/town/layout.ts` 的坐标表摆上地图，遮挡靠 ply2d 自带的 y 深度排序。旧溪边小景入口保持原样。

体素小件对比页是第三个入口，打开 <http://localhost:5173/props.html>：上排摆石灯笼、石头、水井、木桥四件的单层 `sprite.png`，下排摆场景实际使用的版本——石头用四视图雕刻后烘焙的体素精灵，其余三件闸门未通过、退回单层；两排同一件按列对齐，直接比较立体感与星露谷观感。

## 常用命令

以下命令都在 `scene-demo/` 目录下执行：

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 启动本地开发服务器，浏览器实时预览场景 |
| `npm test` | 跑全部测试：素材像素化、素材库索引、场景逐像素合成、无头浏览器页面快照 |
| `npm run typecheck` | TypeScript 类型检查 |
| `npm run build` | 类型检查并打包到 `scene-demo/dist/` |
| `npm run preview` | 预览打包后的产物 |
| `npm run process:asset -- <参数>` | 把一张原始单件素材像素化成场景用的精灵 |
| `npm run process:stone-views -- <参数>` | 把石头四视图模型表拆成四张视图并像素化 |
| `npm run check:views -- <参数>` | 四视图堆叠闸门：对四视图模型表生成切片条带和检查图 |
| `npm run bake:voxel -- --name <素材名>` | 把通过闸门的四视图小件雕刻成体素并按共用配置烘焙成 `voxel.png` |
| `npm run bake:ground` | 按参数重新烘焙 1024×576 的地面底图（4 帧水面动画） |

## 素材库

素材一件一个目录，放在 `scene-demo/assets/library/<id>/` 下：AI 原图、四视图模型表、像素化结果、闸门检查图和本地生成记录都待在同一个目录里，不会再散到 `assets/original/`、`assets/processed/`、`assets/checks/` 三处。目录名就是素材 id，`scene-demo/assets/manifest.json` 是跨目录的唯一索引，记着每件的 prompt、模型、尺寸、文件清单、体积来源和处理参数。

目录里的文件名固定，不跟着素材名再起一遍：

| 文件 | 放什么 |
| --- | --- |
| `raw.png` | AI 出的原始图（整图或单件） |
| `views-raw.png` | 2x2 四视图模型表原图，只有四视图道具才有 |
| `sprite.png` | 像素化后的单件精灵 |
| `ground-0.png` … `ground-3.png` | 烘焙好的整张地面底图与水面动画帧，只有地面素材才有 |
| `top.png`、`side.png`、`front.png`、`back.png` | 从四视图模型表拆出的四张视图，只有四视图道具才有 |
| `slices.png`、`check.png` | 堆叠闸门的切片条带与检查图，四件四视图道具都归档，通过与否都留作证据 |
| `voxel.png` | 通过闸门的四视图道具雕刻后按共用配置烘焙出的体素精灵 |
| `notes.md` | 本地生成记录：闸门判定、重建命令、例外说明，可选 |

manifest 里每条素材的 `files` 列出自己目录内每个产物的文件名，`volumeSource` 记体积来源（`four-view` / `voxel` / `sprite`，整图与地面底图不填）。整图条目用 `scene` 区分属于哪个场景（`pixel-scene` / `topdown-town`），每个场景只有一张 `status: canonical` 的定稿整图，顶层 `keyArt` 按场景指到它；定稿整图另外带 `palette`，草地、水面、屋顶、木料、樱花、枫叶六组色值都在里面，06 票逐件对色照抄它，取值方法与区域说明记在同目录 `notes.md`。第一版的素材已经整库迁进来，`migratedFrom` 保留迁移前的平铺路径，随时能对上老位置；俯视小镇首批 13 件已经生成并入库：每件 `raw.png` + `sprite.png`，石灯笼、石头、水井、木桥四件另有 `views-raw.png` 四视图模型表；07 票过闸门后只有石头 `stone-04` 标 `passed` 并多了 `voxel.png`，其余三件标 `failed` 保留单层。

### 地面底图烘焙

俯视小镇的地面是四张 1024×576 的 PNG（`assets/library/ground-01/ground-0.png` … `ground-3.png`），由 `scripts/bake-ground.ts` 确定性产出：**全部由代码画，不用任何外部材质**。草地先按两档噪声铺大块明暗，再撒 2–5 像素的同色草叶笔触与成簇的草团，最后按噪声密度撒小花；随后叠石板主街、石板广场、三条土路与溪流。四帧的草地、铺装与岸线逐像素相同，只有水面波纹每帧向下游推一段，播起来就是活水。

```bash
cd scene-demo
npm run bake:ground
# 等价于：node scripts/bake-ground.ts --dir assets/library/ground-01
```

- 溪流、主街、广场、土路、桥位的坐标写在 `src/town/ground-layout.ts`，单位是地图像素，08 票的排版直接引用同一份常量；木桥 `BRIDGE` 是 48×16 的桥面，横跨 2.5 格宽的溪流，桥头对准东岸广场下来的土路。
- 画法常量与调色板集中在 `src/town/ground-paint.ts`：草地 7 档绿 + 小花 4 色 + 溪水 6 色 + 岸线 4 色 + 碎石 2 色，加上 `ground-bake.ts` 里的街面 6 色与土路 3 色，整图 32 色，上限 64。草地、水面、街面与土路的色调都是从定稿整图 `key-art-03` 的同色系里按亮度分位抽出来的（来源记在 manifest 的 `processing.toneSource` 与 `assets/library/key-art-03/notes.md`），改色板就得重跑 `npm run bake:ground` 并把四帧一起提交。所有随机都走 `src/town/noise.ts` 的坐标哈希，不碰 `Math.random`，同一份参数重跑逐像素一致。
- 主街与广场是鹅卵石铺装：行距 12、石宽 12/16/20 混排（步距 = 宽 + 1，石缝恒 1 px），12 排一个循环的相位错开，形状用手绘的 6 个 11 行模板盖章（顶高光、石身、底暗边，四角各剪 1–2 px），外圈留 1 px 缝色、里圈压一条整石板路缘。画法依据见 [docs/research/cobblestone-street.md](./docs/research/cobblestone-street.md)——别再回去用椭圆阈值或距离场定义缝宽，那两种做法保证不了缝宽恒定，交界处会叠成暗斑或粘连。
- 水面的波光是沿流向的短笔（4–8 像素一段、断口不等长），每帧整体推进「段长 / 帧数」= 3.5 像素，四帧走完一段就无缝循环；岸线内缘只向内收，桥面永远盖得住水面。
- `tests/ground-bake.test.ts` 会比对两次烘焙结果与库里提交的四帧，并断言「水面之外逐像素不变、水面之内确实在动」；改画法或布局常量后记得重跑 `npm run bake:ground`。
- 命令行只收一个目录参数；帧数、帧间隔、调色板是地面专用参数，写在 `src/town/ground-bake.ts`、`src/town/ground-paint.ts` 与 `src/town/constants.ts` 的常量里，不开放成命令行开关。为什么地面最终改成全程序化，见 [docs/adr/0004-procedural-ground.md](./docs/adr/0004-procedural-ground.md)。

### 首批 13 件素材（06 票）

俯视小镇首批 13 件以定稿整图 `key-art-03` 为参考逐件生成，统一 1024×1024 PNG、纯洋红底，再用 `npm run process:asset` 抠图、最近邻缩到目标框内、量化到 ≤32 色。两栋房屋走 `pro`（`doubao-seedream-5.0-pro`），其余走 `flash`（`doubao-seedream-5-0-flash`）；每件默认只请求 1 张，不自动重试，人工返工的记录在 06 票 Comments。`--model` 同时认 `pro` / `flash` 别名，manifest 的 `model` 记实际模型 ID。

| 素材 | 目标尺寸 | 实际输出 | 模型 |
| --- | --- | --- | --- |
| `house-01` 瓦顶主屋 | 80×72 | 72×72 | pro |
| `house-02` 木屋 | 64×64 | 62×64 | pro |
| `torii-01` 鸟居 | 48×40 | 45×40 | flash |
| `sakura-01` 樱花树 | 48×64 | 48×48 | flash |
| `maple-01` 枫树 | 48×64 | 48×61 | flash |
| `tree-04` 绿树 | 40×56 | 40×52 | flash |
| `bush-02` 灌木 | 24×20 | 24×20 | flash |
| `well-01` 水井 | 24×24 | 22×24 | flash |
| `lantern-01` 石灯笼 | 16×24 | 14×24 | flash |
| `bridge-01` 木桥 | 48×16 | 48×16 | flash |
| `fence-01` 栅栏段 | 16×16 | 16×8 | flash |
| `stone-04` 石头 | 16×12 | 16×12 | flash |
| `flower-01` 花草 | 16×16 | 16×13 | flash |

石灯笼、石头、水井、木桥四件同时生成了 2×2 四视图模型表（`views-raw.png`，1024×1024、洋红底、四格同比例），manifest 里记成 `files.views`。07 票跑完 `npm run check:views` 后，四件的 `viewSheet.gateStatus` 已定：只有石头 `stone-04` 标 `passed`、`volumeSource` 改为 `four-view` 并拆出四张视图与 `voxel.png`；石灯笼、水井、木桥三件标 `failed`、保持 `sprite`，检查产物与判定理由记在各自 `notes.md`。

- 洋红底按 `#FF00FF` 抠除；一般件容差 48，樱花树用 158——它的暖粉阴影最多到 ~159，洋红底从 ~160 起，158 正好把底抠净又保住整片树冠；容差 48 会把亮粉当洋红抠空。
- 花草这类细叶素材仍用 48：调高会把叶片之间的洋红晕一起抠掉，最近邻缩到 16 px 后只剩几粒花心。
- 栅栏 `fence-01` 用 16 色压掉小尺寸噪点，并把最右列复制成最左列，保证横向平铺接缝逐像素一致；`processing.tileableEdges` 记了这一步。
- 木桥 `bridge-01` 的源图精灵是 40×16，按 08 票的 48×16 桥位横向拉伸到 48×16 后入库，`processing.forcedSize` 记了强制尺寸；桥面能盖住 2.5 格宽的溪流。
- 色板对照结果记在 06 票 Comments：屋顶、木料主色最近距离 10–35，樱花主粉 19–25，枫叶主橙红 26–40，色相不漂移；鸟居朱红不在六组色板里，按参考图单独取色。

### 重新处理一张素材

素材分三种：**整图**只用来看整体风格和构图，不直接进场景；**单件**是透明背景的单张物体图，像素化后成为场景里的一个**精灵**；**地面底图**不走 AI，由 `scripts/bake-ground.ts` 程序化烘焙成四帧（见上一节）。

以重新处理 `tree-02` 为例：

```bash
cd scene-demo
npm run process:asset -- --input assets/library/tree-02/raw.png --output assets/library/tree-02/sprite.png --key ff00ff --tolerance 48 --max-width 52 --max-height 52 --max-colors 32
```

参数说明：

- `--input` / `--output`：输入的原始图和输出的处理后精灵，可以重复多组，按顺序一一对应（溪水两帧可以一次处理两张）
- `--key` / `--tolerance`：抠掉纯色背景的底色（6 位十六进制）和容差；不需要抠图时省略
- `--downsample`：降采样方式，`nearest`（默认）或 `box`。单件用 `nearest` 守住硬边；`box` 是区域平均，用于大面积图像（最近邻在一个 6×6 源块里只取 1 个像素，会把原图的颗粒放大成雪花噪点，实测数字见 `.scratch/pixel-scene` 10 号票）
- `--max-width` / `--max-height`：缩放到这个框内并裁掉透明边，缩放方向由 `--downsample` 决定
- `--max-colors`：调色板颜色数上限，默认 32

每张素材实际用的参数以 `manifest.json` 里该素材的 `processing` 字段为准，照抄即可。重新处理完成后刷新浏览器就能看到效果。

### 四视图堆叠闸门（切片前检查）

四视图模型表在拆分像素化之前必须先过**堆叠闸门**：用一条固定的命令跑上游 `sprite-stacking` 技能，产出切片条带、检查图和交互式转台，人看过检查图确认四视图一致后才继续。技能副本在 `tools/sprite-stacking/`（记录上游 commit 与 MIT 许可证），Python 依赖装在项目内虚拟环境里，第一次使用先按 `tools/sprite-stacking/UPSTREAM.md` 建好 venv。

```bash
cd scene-demo
npm run check:views -- --input assets/library/stone-03/views-raw.png --name stone-03 --slices 36
```

参数说明：

- `--input` / `--name`：2x2 四视图模型表和素材名，必填；产物默认写进该素材的库目录 `assets/library/<素材名>/`，跨目录时可以用 `--out` 改
- 其余参数（`--slices`、`--shade`、`--bg-tol` 等）原样转发给上游 `views_to_slices.py`；`--bg-tol` 不传时用 60，因为 AI 生成的洋红底带压缩噪点，上游默认的 28 抠不干净
- 产物：`slices.png` 切片条带、`check.png` 检查图（四视图 + 8 角度转台 + 1:1 瓦片 + 爆炸图）入版本库；`viewer.html` 交互式转台只本地看（石头这一件约 150 KB），已在 `scene-demo/.gitignore` 里排除
- 退出码非零表示闸门失败（文件缺失、视图数量不对、图片为空等），失败不推进该素材的像素化、雕刻和入场景，也不自动重试生成；已经入了场才被判定不通过的道具按工单记录处理（目前只有一块石头，见下一节）

### 体素小件过闸门与烘焙（07 票）

四件四视图小件逐件跑过闸门，判定与检查产物都在各自的 `notes.md` 与 `check.png` 里：

| 素材 | 闸门 | 理由 | 后续路线 |
| --- | --- | --- | --- |
| `stone-04` 石头 | 通过 | 四视图正交、比例在 14% 容差内（深度差 13%、宽高差 ≤3%）、无空洞 | 雕刻成 8×6×5 体素并烘焙成 `voxel.png` |
| `lantern-01` 石灯笼 | 失败 | TOP 深度比 SIDE 大 30%、宽度比 FRONT/BACK 大 15–16% | 退回单层 `sprite.png` |
| `well-01` 水井 | 失败 | TOP 只有石井圈、没有木架，与侧/前/后视图语义不一致；封闭空隙留下成片洋红 | 退回单层 `sprite.png` |
| `bridge-01` 木桥 | 失败 | TOP 深度与 SIDE 差 44%、SIDE 与 FRONT 高度差 45%；栏杆封闭空隙留洋红 | 退回单层 `sprite.png` |

通过闸门的件按目标体素规格拆视图、雕刻并烘焙：

```bash
cd scene-demo
npm run process:stone-views -- --input assets/library/stone-04/views-raw.png --name stone-04 --size 8x6x5 --key ff00ff --tolerance 48 --max-colors 32
npm run bake:voxel -- --name stone-04
# 输出：体素 8x6x5 → 精灵 15x11，锚点 (7, 10)
```

- 四件共用的烘焙配置在 `src/town/voxel-bake.ts` 的 `VOXEL_BAKE_CONFIG`：俯角 `squash` 取场景的 `TOWN_SQUASH`（0.97）、`lift` 1、光照方向 `[-0.52, -0.40, 0.75]`、1px 深色描边、投影阴影 `shiftX 0.4 / shiftY 0.22` 加 Bayer 抖动、四周 `padding` 1。四件目标体素规格（石灯笼 6×6×14、石头 8×6×5、水井 10×10×8、木桥 16×6×4）与雕刻参数也在这份表里；当前只有 `stone-04` 通过闸门真正烘焙。
- 锚点统一取**底边中心** = 脚下站位点：`anchorX = width >> 1`、`anchorY = height - 1`，体素前下边缘中心投影到锚点；宽度给右侧投影阴影留余量并左右对称补齐，高度给上方描边留 1px，阴影向下溢出画布的部分直接裁掉，锚点保持在最底行。`manifest.json` 的 `voxelBake` 记录了体积、产物尺寸与锚点。
- 运行时由 `src/town/props.ts` 的 `resolveTownPropSprite` 决定用哪版：`volumeSource` 是 `four-view` 且 `voxel.png` 存在才用体素版，否则退回单层 `sprite.png`，缺四视图或烘焙失败都不会在场景里留空白。`props.html` 就是这套解析的浏览器对比页。
- 浏览器对比结论（`props.html`，4 倍放大）：石头的单层 `sprite.png` 更接近星露谷观感——尺寸 16×12、灰蓝高光与青苔对比清楚，和周围手绘立面同一套画风；体素烘焙版有真实体积和烘焙阴影，但 8×6×5 体素在 1 像素/体素下只有约 8 像素宽、整体偏暗，画面里读起来像一块小暗石，和单层版的占位差一倍左右。石灯笼、水井、木桥三件闸门未通过，场景里仍是单层版。

### 场景排版与遮挡（08 票）

13 件素材按 `src/town/layout.ts` 的坐标表摆上 1024×576 地图，共 71 个实体：东岸北部主街沿街是瓦顶主屋、木屋、水井、四段栅栏与一盏石灯笼；溪流中段是 48×16 木桥与东西桥头两盏石灯笼；东岸南部樱花道两侧七棵樱花树通向鸟居，鸟居旁两段栅栏、两盏石灯笼；西岸九棵枫树沿小径铺开；绿树 8 棵、灌木 8 丛、石头 8 块、花草 15 簇作为散点。全部靠 `createScene` 自带的 y 深度排序决定前后遮挡，不手工分层；每件精灵锚点统一取底边中心 = 脚下站位点，`src/town/scene.ts` 的 `populateTownLayout` 按表添加实体。

- 溪流、主街、广场、土路与桥位直接引用 `src/town/ground-layout.ts` 的常量：木桥按 `BRIDGE` 底边中心 `(556,286)` 落地，鸟居立在 `SAKURA_PATH` 终点下方半格 `(832,496)`，水井落在 `PLAZA` 内，两栋房屋分列 `MAIN_STREET` 南北；溪边石头按 `streamCenterXAt(y)` 横向偏移，桥头灯笼以桥面底边中心为基准，鸟居旁的栅栏与灯笼以鸟居站位为基准。
- 房屋与树用整格占位（`TileFootprint`，一格 16 像素）保证互不叠穿：两栋房屋、七棵樱花、九棵枫树、八棵绿树共 26 个占位，测试逐格校验不重叠、不出地图、不压溪流与岸线。
- 初始相机落在东岸北部主街西段 `(785, 96)`，一屏能看到两栋房屋、水井、主街与广场；WASD 平移全程地面铺满、不露兜底底色。
- 石头 `stone-04` 用 07 票的体素烘焙版 `voxel.png`，其余 12 件用单层 `sprite.png`；`src/town/main.ts` 加载 13 件素材后交给 `populateTownLayout`，体素图读取失败时退回单层精灵，不让一件小道具拖垮整个场景。
- 测试在 `tests/town-layout.test.ts`：实体 id 与数量符合分区表、占位不叠穿、精灵不出图且不压溪水/主街/广场/土路（桥与鸟居等归属处除外）、桥/鸟居/水井/房屋对齐 04 常量、同 x 不同 y 的两件物体渲染顺序随 y 变化、相机斜向扫过全图不露底、东岸樱花粉与西岸枫叶橙的像素抽样。4 倍全图截图留档在 `.screenshots/topdown-town-4x.png`（截图目录不进版本库）。

### 石头四视图（精灵堆叠实验）

第二块前景石头来自一张 2x2 的四视图模型表 `assets/library/stone-03/views-raw.png`，四个格子依次是顶、侧、前、后视图。处理命令：

```bash
cd scene-demo
npm run process:stone-views -- --input assets/library/stone-03/views-raw.png --name stone-03 --size 30x20x11 --key ff00ff --tolerance 48 --max-colors 32
```

`--size` 依次是体素体积的宽、深、高；四个视图会分别变成顶 30×20、侧 20×11、前/后 30×11，产物按约定命名成 `top.png` / `side.png` / `front.png` / `back.png` 写进该素材的库目录（`--output-dir` 可改）。`src/scene.ts` 的 `createPixelScene` 收到 `stoneViews` 时，用 ply2d 的 `carveFourViews` 雕刻成体素，再按场景俯角烘焙成一张普通像素精灵替换 `stone-02`；不传 `stoneViews`、四视图加载失败或雕刻抛错时都会退回原来的单层石头，主场景其余精灵不受影响（`src/main.ts` 对实验单独加载并降级）。

> 闸门判定：这块石头的四视图在 02 验收里被判**不通过**（SIDE 与 TOP/FRONT 的深度、高度比例差 19% / 11%，前/后视图在 08 的 30×11 网格里横向多放大约 77%，检查图见 `assets/library/stone-03/check.png`，生成记录见同目录 `notes.md`）。03 决定**保留**它作为「四视图 → 雕刻 → 烘焙 → 入场景」链路可行的实验证据，这是对「失败不推进」规则的一次显式例外；代价、边界和为什么是例外见 [`.scratch/sprite-stacking-gate/issues/03-revert-or-keep-stone-03.md`](./.scratch/sprite-stacking-gate/issues/03-revert-or-keep-stone-03.md)。

### 重新生成原始 AI 图（可选）

上两节是从已有的原始图重新做像素化。如果连原始 AI 图都要重出，走本机的 `byted-ark-seedream-skill`，它不在 demo 的 npm 脚本里：

```bash
# 在本机 skill 目录下执行（目录位置随安装方式不同，先确认 scripts/generate.js 在哪）
node scripts/generate.js --model doubao-seedream-5-0-flash --prompt "<照抄 manifest 里该素材的 prompt>" --size 1024x1024 --output_format png --optimize false
```

- prompt、模型、尺寸照抄 `manifest.json` 里对应素材，就能复现同一张图；图生图的单件还要用 `--reference_images` 传参考图（第一版用 `assets/library/key-art-01/raw.png`，俯视小镇用 `assets/library/key-art-03/raw.png`；本地文件需要先转成 Base64 Data URI，命令行太长时先把参考图压到 320×180 JPEG）。
- API Key 存在仓库根目录 `.env` 的 `ARK_API_KEY` 里（已被 `.gitignore` 忽略，不要写进代码或文档）；脚本只认运行环境变量 `ARK_API_KEY`，不会自己读 `.env`，启动前需要把该值注入环境。
- 每次请求只出 1 张，脚本不自动重试；生成失败或效果不满意时由你手动决定是否再来一次。
- 生成的图会下载到脚本输出的本地目录，按 stdout JSON 里的路径取图。
- 新图覆盖到 `assets/library/<id>/raw.png`（四视图道具是 `views-raw.png`）后，按上面的 `npm run process:asset` 重新像素化；如果换了 prompt 或尺寸，记得同步更新 manifest 里该素材的 `prompt`、`size`、`source`。具体来源见各素材的 `source` 字段。

## 目录结构

```
scene-demo/
├── index.html                  溪边小景入口，含 320×180 的 #scene 画布
├── town.html                   俯视小镇入口，同样一块 320×180 画布，脚本走 src/town/
├── props.html                  体素小件对比页：上排单层、下排场景实际版本
├── vite.config.ts              三个页面入口的打包配置
├── src/
│   ├── scene.ts                场景合成：精灵摆位、遮挡、溪水切帧、石头堆叠实验烘焙
│   ├── main.ts                 浏览器入口：加载精灵、按 4 倍显示、定时切帧
│   ├── town/
│   │   ├── constants.ts        逻辑画布、地图格数、squash、平移速度
│   │   ├── canvas.ts           浏览器侧画布工具：加载 RGBA 素材、把 stage 像素写回页面
│   │   ├── camera.ts           世界↔屏幕换算、相机边界、WASD 平移步进
│   │   ├── input.ts            WASD 与方向键输入，失焦/指针离开窗口时清空
│   │   ├── ground-layout.ts    地面排版坐标：溪流、主街、广场、土路、桥位
│   │   ├── ground-paint.ts     程序化作画：草地笔触、溪流波光、岸线碎石
│   │   ├── noise.ts            确定性哈希与平滑噪声，程序化作画的随机来源
│   │   ├── ground-bake.ts      地面烘焙：铺草地、画土路与鹅卵石街面、叠四帧水面
│   │   ├── voxel-bake.ts       四件共用的体素烘焙配置、规格表与烘焙函数
│   │   ├── props.ts            小道具精灵解析：体素烘焙版优先，缺四视图退回单层
│   │   ├── props-preview.ts    体素小件对比页入口：单层与场景实际版本两排摆放
│   │   ├── layout.ts           场景排版坐标表：13 件素材的分区、整格占位与站位点
│   │   ├── scene.ts            俯视小镇骨架：createScene、排版实体、地面裁切、每帧合成
│   │   └── main.ts             俯视小镇浏览器入口：加载四帧地面与 13 件素材、显示放大、水面切帧
│   ├── pixelate.ts             像素化纯函数：抠图、最近邻与区域平均缩放、调色板量化
│   └── style.css               页面样式
├── scripts/
│   ├── process-asset.ts        像素化命令行工具
│   ├── process-stone-views.ts  四视图模型表拆分与像素化工具
│   ├── check-views.ts          四视图堆叠闸门包装命令
│   ├── bake-voxel.ts           四视图小件雕刻成体素并烘焙 voxel.png 的工具
│   └── bake-ground.ts          地面底图烘焙命令行工具
├── assets/
│   ├── library/                素材库：一件一个目录，目录名就是素材 id
│   │   ├── tree-01/            raw.png + sprite.png
│   │   ├── key-art-03/         俯视小镇定稿整图 raw.png + notes.md（色板与地面调色记录）
│   │   ├── ground-01/          ground-0.png … ground-3.png（4 帧水面动画）
│   │   ├── stone-03/           views-raw.png + 四张视图 + 闸门产物 + notes.md
│   │   ├── stone-04/           石头：views-raw.png + 四张视图 + 闸门产物 + voxel.png + notes.md
│   │   └── house-01/           俯视小镇首批 13 件：raw.png + sprite.png，四件另有 views-raw.png
│   └── manifest.json           素材索引：prompt、模型、尺寸、文件清单、体积来源、处理参数、烘焙记录
└── tests/                      像素化、场景合成、素材库、页面快照、闸门命令行、体素烘焙、小镇排版测试
```

更多背景：术语统一见根目录 [GLOSSARY.md](./GLOSSARY.md)，渲染路线取舍见 [docs/adr/0001-single-layer-sprites-with-one-stacking-experiment.md](./docs/adr/0001-single-layer-sprites-with-one-stacking-experiment.md)，四视图堆叠闸门的定位与产物约定见 [docs/adr/0002-four-view-sprite-stacking-gate.md](./docs/adr/0002-four-view-sprite-stacking-gate.md)，鹅卵石街面的画法与工程取舍（含踩过的坑）见 [docs/research/cobblestone-street.md](./docs/research/cobblestone-street.md)。
