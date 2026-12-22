# 03: 决定场景里 stone-03 的去留

**What to build:** 02 的闸门验收判定 stone-03 的四视图比例不一致（深度差 19%、高度差 11%，前/后视图在雕刻网格里被横向拉伸约 31%），按闸门规则这块石头不该进入场景；但 08 早于闸门落地，已经把 stone-03 烘焙成精灵替换了原来的单层 stone-02。这里要把「保留现状」还是「退回单层 stone-02」定下来，并在需要时真的改代码。02 已登记这条冲突：spec 的失败处置要求「保留单层石头」，而回退属于 08 的实现、超出闸门 feature 的 Out of Scope，所以没有在现场擅自回退。

**Blocked by:** 02 石头四视图闸门验收

**Status:** needs-triage

- [ ] 决定保留还是退回，并把理由写进本工单（引用 `assets/checks/stone-03/check.png` 的观察）
- [ ] 若退回：去掉 `src/main.ts` 的 `stoneViews` 加载与 `src/scene.ts` 的烘焙分支，场景回到单层 stone-02；同时决定 `processed/stone/stone-03-*.png` 与 `manifest.json` 里四条 `stone-03-*` 记录保留还是删除
- [ ] 若保留：确认 `README.md` 石头实验一节的闸门失败标注与实际决定一致，并在工单说明接受这 31% 拉伸的理由
- [ ] 无论哪种：`npm test` 与页面快照通过，`assets/checks/stone-03/` 的检查产物继续作为证据保留
- [ ] 不修改上游 `ply2d` 参考目录

## Comments
