# 01: 重绘星露谷物语式俯视场景

**What to build:** 现有 `pixel-scene` 的 01–10 全部完成后，另起一个独立 feature，重绘一版星露谷物语式的俯视像素场景。届时应先写新的 spec，再拆 tickets；复用已落地的四视图堆叠闸门，但场景视角、素材清单和排版都重新设计。

**Blocked by:** `pixel-scene` 01–10 全部完成

**Status:** needs-triage

- [ ] 等 `pixel-scene` 01–10 收尾后，写 `.scratch/topdown-scene/spec.md`
- [ ] 在 spec 中明确俯视视角参数、瓦片/非瓦片路线、素材清单与遮挡规则
- [ ] 四视图立体道具走已落地的堆叠闸门，普通精灵继续走单件流程
- [ ] 不修改上游 `ply2d` 参考目录
