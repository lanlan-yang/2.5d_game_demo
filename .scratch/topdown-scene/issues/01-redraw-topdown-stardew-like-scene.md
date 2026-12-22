# 01: 重绘星露谷物语式俯视场景

**What to build:** 现有 `pixel-scene` 的 01–10 全部完成后，另起一个独立 feature，重绘一版星露谷物语式的俯视像素场景。届时应先写新的 spec，再拆 tickets；复用已落地的四视图堆叠闸门，但场景视角、素材清单和排版都重新设计。

**Blocked by:** `pixel-scene` 01–10 全部完成（已满足：01–09 验收通过，10 转 `wontfix` 并把噪点诊断并入本 spec）

**Status:** ready-for-agent

- [x] 等 `pixel-scene` 01–10 收尾后，写 `.scratch/topdown-scene/spec.md`
- [x] 在 spec 中明确俯视视角参数、瓦片/非瓦片路线、素材清单与遮挡规则
- [x] 四视图立体道具走已落地的堆叠闸门，普通精灵继续走单件流程
- [x] 不修改上游 `ply2d` 参考目录

## Comments

- 2026-12-22：本票作为本轮重绘的总入口，具体实现在 02–10 号票。经 `grill-with-docs` 会话逐轮问答定稿，结论写在 [`spec.md`](../spec.md)，投影与地面路线的不可逆取舍记在 [`docs/adr/0003-topdown-projection-and-ground-route.md`](../../../docs/adr/0003-topdown-projection-and-ground-route.md)。与最初设想的差异：俯角从「3/4 斜俯视」改为 `squash 0.97` 的正俯视；不引入角色，用 WASD 平移相机；房屋与树保留手绘立面（正俯视下真体积会把立面压成屋顶），只有石灯笼、石头、水井、木桥走四视图体素；首批素材收到 13 件。
