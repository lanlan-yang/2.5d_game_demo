# 03: 素材库规范与工具链

**What to build:** 把素材从「`assets/original/` + `assets/processed/` 平铺」改成**一件一目录**的素材库：`assets/library/<id>/` 里放 AI 原图、四视图模型表、像素化结果、闸门检查图与本地生成记录。`manifest.json` 仍是唯一索引，新增 `files`（各产物相对路径）与 `volumeSource`（`four-view` / `voxel` / `sprite`）字段。同时给像素化工具加上区域平均降采样选项，因为 10 号票的诊断结论是噪点来自最近邻（原图 1.6% → 最近邻 16.4% → 区域平均 7.3%）。

**Blocked by:** 02 地图骨架与相机

**Status:** ready-for-agent

- [ ] 定义素材库目录约定并写进 README（一件一目录、目录内各产物的固定文件名）
- [ ] `scripts/process-asset.ts` 增加降采样方式参数（`nearest` / `box`），默认仍是 `nearest`，地面与大面积贴图用 `box`
- [ ] `manifest.json` 增加 `files` 与 `volumeSource` 字段，旧条目迁移到新结构且可追溯
- [ ] 迁移或新建首批 13 件素材的库目录骨架（可以是空目录加条目占位，素材在 06 票填）
- [ ] 测试：`box` 降采样后同一输入的输出逐像素一致；`files` 里列出的路径全部存在；`volumeSource` 取值校验
- [ ] `npm test`、`npm run typecheck`、`npm run build` 全绿

## Comments

- 2026-12-22：降采样改造的依据来自 `pixel-scene` 10 号票的实测诊断，数字见本票正文；`volumeSource` 三分法来自本轮 grill 的决定（小件体素、大件手绘立面）。
