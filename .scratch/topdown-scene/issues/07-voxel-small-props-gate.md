# 07: 体素小件过闸门

**What to build:** 把石灯笼、石头、水井、木桥这四件四视图道具按**堆叠闸门**流程做成体素烘焙的立体小件：`npm run check:views` 产出切片条带与检查图，人看过确认四视图正交、比例一致、没有空洞后才放行；放行后用 `carveFourViews` 雕成体素（石灯笼 6×6×14、石头 8×6×5、水井 10×10×8、木桥 16×6×4），再按场景 `squash 0.97` 烘焙成精灵缓存，阴影烘焙进贴图。闸门不通过只回退这一件到 `sprite` 路线，不阻塞其余件。

**Blocked by:** 06 首批 13 件素材

**Status:** done

- [x] 四件各跑一次 `npm run check:views`，检查图归档到素材库对应目录
- [x] 每件在工单里写下「通过/失败 + 理由」，失败不自动重试生成
- [x] 通过的件雕刻成体素并烘焙成精灵，`volumeSource` 改成 `four-view`
- [x] 烘焙参数（俯角、光照、描边、阴影）抽成一份共用配置，四件共用，避免各调各的
- [x] 测试：烘焙产物尺寸与锚点符合约定；缺四视图时退回单层不留空白；缺 Python 环境时闸门测试整组跳过
- [x] 在浏览器里对比同一件的「体素烘焙」与「单层」两版，把结论记进工单评论（哪一版更接近星露谷观感）

## Comments

- 2026-12-22：正俯视下体素会以顶面为主，这四件选的是「顶面轮廓仍能认出是什么」的类别；房屋与树不做四视图的原因见 ADR-0003 与 spec 的 Implementation Decisions。
- 2026-12-22 闸门判定（四件都跑了 `npm run check:views`，检查图 `check.png` 与 `slices.png` 归档到 `assets/library/<id>/`，判定与原始包围盒也写进各自 `notes.md`；失败件没有自动重试生成）：
  - `lantern-01` 石灯笼：**失败**。原始包围盒 TOP 279×340、SIDE 239×451、FRONT 234×454、BACK 238×454；TOP 深度比 SIDE 大 30%，TOP 宽度比 FRONT 大 16%、比 BACK 大 15%，都超过 14% 容差并触发告警。方向正确、没有空洞，问题只在顶面相对侧面明显过胖。回退单层 `sprite.png`，`volumeSource` 保持 `sprite`。
  - `stone-04` 石头：**通过**。原始包围盒 TOP 373×327、SIDE 376×328、FRONT 375×319、BACK 374×319；深度差 13%（在 14% 容差内，未告警）、宽度差 0.5%、高度差 2.7%，四视图正交、轮廓连贯、无空洞，8 角度转台没有露底。拆分并雕刻成 8×6×5 体素，烘焙成 `voxel.png`（15×11，锚点 (7, 10)），`volumeSource` 改为 `four-view`。
  - `well-01` 水井：**失败**。比例在容差内，但 TOP 格只有石井圈、没有侧/前/后视图里的木柱与横梁，四视图语义不一致；视觉外壳取交集会把木架裁掉。另外木架与井圈之间的封闭空隙不连到视图外缘，闸门洪泛抠不净，检查图与切片里留下成片洋红/粉色像素（SIDE/FRONT/BACK 各约 1.2–2.0 万）。回退单层 `sprite.png`。
  - `bridge-01` 木桥：**失败**。TOP 深度 243 与 SIDE 深度 433 差 44%，SIDE 高度 181 与 FRONT 高度 99 差 45%（上游自动排序因此把 SIDE/FRONT 对调），远超容差；栏杆与桥面之间的封闭空隙同样留下洋红条带（各约 0.3 万像素）。回退单层 `sprite.png`。
- 2026-12-22 烘焙实现：`src/town/voxel-bake.ts` 的 `VOXEL_BAKE_CONFIG` 是四件共用配置（`squash` 取 `TOWN_SQUASH` 0.97、`lift` 1、光照 `[-0.52, -0.40, 0.75]`、1px 描边、阴影 `shiftX 0.4 / shiftY 0.22` 加 Bayer 抖动、四周 `padding` 1），四件目标体素规格与雕刻参数放在同文件 `VOXEL_PROP_SPECS`；`npm run bake:voxel -- --name stone-04` 读 top/side/front/back 雕刻并写出 `voxel.png`。锚点统一取底边中心（`anchorX = width >> 1`、`anchorY = height - 1` = 脚下站位点），阴影向下溢出画布的部分裁掉以保持锚点在最底行；`manifest.json` 新增 `voxelBake` 记录体积、产物尺寸与锚点。运行时 `src/town/props.ts` 的 `resolveTownPropSprite` 在 `four-view` 且 `voxel.png` 存在时用体素版，缺四视图/烘焙图时退回单层 `sprite.png` 不留空白。
- 2026-12-22 浏览器对比：新增 `props.html`（`src/town/props-preview.ts`），在俯视小镇地面场景里上排摆四件单层 `sprite.png`、下排摆场景实际使用的版本（石头为体素烘焙，其余三件回退单层），4 倍整数放大后截图核对。**结论：石头的单层 `sprite.png` 更接近星露谷观感**——16×12 的尺寸、灰蓝高光与青苔对比清楚，和周围手绘立面同一套画风；体素烘焙版有真实体积和贴图里的阴影，但 8×6×5 体素按 1 像素/体素投影后主体只有约 8 像素宽、整体偏暗，画面里读起来像一块小暗石，占位约只有单层版一半。三件闸门失败的件没有体素版，仍是单层。
- 2026-12-22 验证：`npm run typecheck`、`npm run build`、全量 `npm test` 通过；新增 `tests/voxel-bake.test.ts`（stone-04 雕刻尺寸 8×6×5、烘焙产物尺寸/锚点约定、阴影像素、与入库 `voxel.png` 逐像素一致）与 `tests/town-props.test.ts`（体素优先、缺四视图退回单层且场景合成后道具区域不留空白）；`tests/check-views.test.ts` 新增的闸门用例仍在 `describe.skipIf(!existsSync(VENV_PYTHON))` 整组内，缺 Python 环境整组跳过。
- 2026-12-22 代码审查修正：ply2d 的体素光栅化把绘制范围夹在 `[1, ah-2]`，原先 `height = topExtent + 1` 会把体素最底一行裁掉、锚点行只剩阴影。现改为临时多给一行工作画布画完再裁掉，保持尺寸 15×11 与锚点 (7,10) 不变，锚点行就是体素本体底边；测试改为断言锚点像素是本体而非阴影。另把 `TownVolumeSource` 的 `voxel` 也纳入体素图解析、预览页去掉重复的 `volumeSource` 硬编码、抽出 `src/town/canvas.ts` 复用浏览器加载/回写逻辑、复用 `createSpriteCache`，并修掉 README 里残留的 `pending` 旧说法。
