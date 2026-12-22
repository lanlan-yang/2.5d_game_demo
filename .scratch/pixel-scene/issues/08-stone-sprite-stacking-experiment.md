# 08: 石头精灵堆叠实验

**What to build:** 拿一块石头做精灵堆叠可行性实验：生成顶、侧、前、后四视图透明单件，用 ply2d 的四视图雕刻（carveFourViews）生成体素，再作为立体精灵放进场景。实验结果无论如何都不影响主场景交付。

**Blocked by:** 06 植被点缀补齐成完整静态场景

**Status:** ready-for-agent

- [x] 石头四视图透明单件生成并完成像素化处理，manifest 记录四张视图
- [x] 尝试用 carveFourViews 雕刻并作为精灵放入场景
- [x] 成功：场景里出现该立体石头精灵且不影响其他精灵；失败：在工单评论记录原因，保留原有单层石头，主场景保持完好

## Comments

- 2026-12-22：四视图生成：用 flash 模型调用本地 `byted-ark-seedream-skill` 的 `generate.js`（`--model flash --size 1024x1024 --output_format png --optimize false --watermark false --offline-models`，text-to-image，每次请求只出 1 张、未自动重试，`ARK_API_KEY` 仅运行时从本地 `.env` 注入），一次生成 2x2 排布的四视图模型表，左上 TOP、右上 SIDE、左下 FRONT、右下 BACK，纯洋红底、无投影无文字。原始图存为 `scene-demo/assets/original/single/stone-03-views-raw.png`。实测四个视图是同一块偏扁的青灰石头，比例接近但正/后视图更像 3/4 视角，不是严格正交立面。
- 2026-12-22：拆分与像素化：新增 `scripts/process-stone-views.ts`（`npm run process:stone-views`），先把整张模型表按 `#FF00FF` 容差 48 抠成透明、再统一量化到 ≤32 色，然后按 2x2 切格、裁透明边、最近邻下采样到雕刻网格：顶 30×20、侧 20×11、前/后 30×11，输出 `assets/processed/stone/stone-03-{top,side,front,back}.png`。先在量化后抠图会把洋红与石头混成调色板色、在侧视图边缘留下粉色残点；改成先抠图后量化才干净。manifest 追加 `stone-03-top/side/front/back` 四条记录（prompt、模型、尺寸、来源、`view`、处理参数与目标尺寸）。
- 2026-12-22：雕刻与入场景：`src/scene.ts` 新增 `bakeCarvedStoneSprite` / `carveStoneSprite`，用 `carveFourViews`（`round: true`、`bevel: 1`、`shade: 0.2`）雕成 30×20×11 体素；未做圆角裁剪时转台方块感明显，圆角后轮廓更贴近石头。考虑到场景其余精灵都是烘焙好的单层缓存，且逐帧重绘体素会带来不必要的开销，这里把体素按场景俯角 `SCENE_SQUASH` 投影成一张 32×25 的透明像素图并描 1px 深色轮廓，再走原来的 `createSpriteCache` 当普通精灵摆放，而不是作为 live volume 每帧重算。`SceneSprites` 新增可选 `stoneViews`，提供时替换 `stone-02`（实体 id `stone-02-stack`），不提供时保留原单层石头；`main.ts` 把四视图从主素材里拆出来单独加载、单独 try/catch，加载失败或雕刻抛错都退回单层石头，实验不会拖垮主场景。
- 2026-12-22：验证与结论：实验成功。`tests/scene.test.ts` 新增四视图尺寸/透明通道/≤32 色断言，以及「立体石头替换第二块单层石头」断言——用新旧石头的缓存跨度并集圈定石头区域，逐像素比较加与不加 `stoneStack` 的两帧，石头以外变化为 0，石头区域变化 >100 像素。`tests/page-snapshot.test.ts` 原有页面快照（320×180、4 倍显示、主色数量、溪水切帧、控制台无报错）继续通过；`npm run typecheck`、`npm test`（25 项）、`npm run build` 通过。放大看：石头呈扁圆带厚度的立体形态，顶面有青苔，侧面比单层石头暗一些、整体像一块厚石饼，没有破洞或漂浮；主场景其余精灵像素不变。四视图加载或雕刻失败会自动退回单层石头，不需要改代码。
