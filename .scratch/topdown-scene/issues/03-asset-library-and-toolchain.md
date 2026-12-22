# 03: 素材库规范与工具链

**What to build:** 把素材从「`assets/original/` + `assets/processed/` 平铺」改成**一件一目录**的素材库：`assets/library/<id>/` 里放 AI 原图、四视图模型表、像素化结果、闸门检查图与本地生成记录。`manifest.json` 仍是唯一索引，新增 `files`（各产物相对路径）与 `volumeSource`（`four-view` / `voxel` / `sprite`）字段。同时给像素化工具加上区域平均降采样选项，因为 10 号票的诊断结论是噪点来自最近邻（原图 1.6% → 最近邻 16.4% → 区域平均 7.3%）。

**Blocked by:** 02 地图骨架与相机

**Status:** ready-for-agent

- [x] 定义素材库目录约定并写进 README（一件一目录、目录内各产物的固定文件名）
- [x] `scripts/process-asset.ts` 增加降采样方式参数（`nearest` / `box`），默认仍是 `nearest`，地面与大面积贴图用 `box`
- [x] `manifest.json` 增加 `files` 与 `volumeSource` 字段，旧条目迁移到新结构且可追溯
- [x] 迁移或新建首批 13 件素材的库目录骨架（可以是空目录加条目占位，素材在 06 票填）
- [x] 测试：`box` 降采样后同一输入的输出逐像素一致；`files` 里列出的路径全部存在；`volumeSource` 取值校验
- [x] `npm test`、`npm run typecheck`、`npm run build` 全绿

## Comments

- 2026-12-22：降采样改造的依据来自 `pixel-scene` 10 号票的实测诊断，数字见本票正文；`volumeSource` 三分法来自本轮 grill 的决定（小件体素、大件手绘立面）。
- 2026-12-22 落地完成，几处值得记下的取舍：
  - **整库迁移，不是只建新骨架**：第一版的 20 条记录全部从 `assets/original/` + `assets/processed/` + `assets/checks/` 搬进 `assets/library/<id>/`，文件名按约定归一成 `raw.png` / `sprite.png` / `views-raw.png` / 四张视图 / `check.png` / `slices.png`；`manifest.json` 每条留 `migratedFrom` 记旧路径，迁移可追溯。旧目录已清空删除，`ply2d/` 未动。
  - **stone-03 折成一条记录**：原来 `stone-03-top/side/front/back` 四条共用一个模型表，与「一件一目录」和术语表「每件素材标注体积来源」对不上，也跟 06 票「13 件素材 = 13 个 id」不一致，所以合并成 `stone-03` 一条，`files` 里列出 `views-raw.png`、四张视图和闸门产物，`processing.outputSizes` 保留四个视图各自的目标尺寸，信息没有丢。
  - **`box` 实现**：`downsampleBox` 按覆盖面积加权、颜色按 alpha 前置乘后平均，非整数倍缩放（如 1024→80）两端像素按比例计入；透明度不会被黑边污染。CLI 默认 `nearest`，`--downsample box` 显式开启；实测同一输入两次输出 SHA-256 一致。
  - **闸门与视图拆分的落点跟着挪**：`check:views` 的默认 `--out` 改成 `assets/library/<素材名>/`，`process:stone-views` 输出改成固定文件名 `<视图>.png` 且 `--output-dir` 默认也是素材库目录（`--name` 决定默认目录），这样重建命令能逐字节复现库里的四张视图（已实测四个文件 hash 一致）。ADR-0002 补了一条落点修订。
  - **旧素材没有重新像素化**：`sky-01` / `hills-01` / `grass-01` 的 `processing.downsample` 仍是 `nearest`，因为第一版场景要「原样保留」作对照，换 `box` 会改画面像素；`box` 留给 04 票的新地面底图。
  - **13 件占位**：manifest 里是 `status: planned`、`files: {}`、带 `targetSize` 的条目，`volumeSource` 按 06 票计划先填 `sprite`；本地建了同名空目录，但 git 不跟踪空目录，目录会随 06 票的产物一起入库，README 已注明。**给 07 票留个记号**：spec 定的四件体素道具是 `well-01`（水井 10×10×8）、`lantern-01`（石灯笼 6×6×14）、`bridge-01`（木桥 16×6×4）、`stone-04`（石头 8×6×5），过闸门后逐件把 `volumeSource` 改成 `four-view`，闸门失败的那件留在 `sprite`。
  - **测试接缝**：落在既有的像素化纯函数测试（`downsampleBox` + `downsample` 选项）与两个新文件：`tests/asset-library.test.ts`（一件一目录、`files` 只是文件名且路径存在、`volumeSource` 三选一、旧 id 可追溯、13 件占位、有产物的条目必须带 prompt/model/size）；`tests/process-asset.test.ts`（命令行层：同一输入两次 `--downsample box` 输出逐字节一致、box 与 nearest 结果确实不同、非法取值非零退出）。`scene.test.ts` 里旧的 manifest 校验搬到新文件，不再按 `file` / `processedFile` 平铺字段断言。
