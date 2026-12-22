# stone-03 生成记录

- 2026-12-22：2×2 四视图模型表（左上 TOP、右上 SIDE、左下 FRONT、右下 BACK）经 `npm run check:views` 产出 `slices.png` 与 `check.png`。
- 闸门判定**不通过**：SIDE 与 TOP 的深度差 19%、FRONT 与 TOP 的高差 11%，前/后视图在 30×11 网格里横向多放大约 77%，细节见 `check.png`。
- 结论：**保留**这一件，作为「四视图 → 雕刻 → 烘焙 → 入场景」链路的实验证据，是对「闸门失败不推进」规则的一次显式例外；代价与边界见 `.scratch/sprite-stacking-gate/issues/03-revert-or-keep-stone-03.md`。

## 重建

```bash
cd scene-demo
npm run check:views -- --input assets/library/stone-03/views-raw.png --name stone-03 --slices 36
npm run process:stone-views -- --input assets/library/stone-03/views-raw.png --name stone-03 --size 30x20x11 --key ff00ff --tolerance 48 --max-colors 32
```
