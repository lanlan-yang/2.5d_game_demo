# 04b: 地面改全程序化 + 四帧水面

**What to build:** 把 04 的「AI 地表样张 + 无缝平铺」整条路线换掉：草地、溪流、岸线全部由 `src/town/ground-paint.ts` 按坐标哈希与平滑噪声画出来，`src/town/ground-bake.ts` 仍负责铺土路与石板铺装，并叠出 4 帧水面动画。产物仍是 1024×576 的 PNG，四帧只有水面波纹不同，草地、铺装与岸线逐像素一致。

**Blocked by:** 04 地面底图烘焙

**Status:** done

- [x] 草地程序化：两档噪声铺大块明暗 → 同色草叶笔触（2–5 像素）+ 成簇草团 → 暗色草叶压亮斑 → 按低频噪声成片撒小花
- [x] 溪流程序化：两档蓝色 + 岸脚岸影 + 1 像素深色硬边，水面沿流向的短波光（4–8 像素一段）+ 亮线下游侧暗影 + 少量白波光
- [x] 岸线：湿沙到干沙过渡、2–3 像素圆石带影子、外缘锯齿缺口让草地探出来
- [x] 水面 4 帧：每帧推进「段长 / 帧数」，四帧走完一段无缝循环；岸线与水色每帧不动
- [x] 运行时接四帧循环（`src/town/main.ts`，140ms 一帧），加载失败退回纯色草地
- [x] 颜色上限从 32 放宽到 64，实测四种帧都是 30 色，无 alpha 空洞
- [x] 测试改成：四帧确定性且与提交产物一致、水面之外逐像素不变、水面之内确实在动、水面不超出设定宽度、噪点指标、布局常量不变
- [x] 浏览器 4 倍目检并截图

## Comments

- 2026-12-22 起因：04 交付后人工目检否掉了草地与水面——4 倍放大下草地是逐像素杂色、模糊后又是一片糊绿，512 样张平铺的重复感明显，溪流是一条平色蓝带加几条横杠。参考锚点仍是 ply2d 演示截图（粉樱、密集短草与小花、分层蓝水与流向波光、石头岸），路线取舍见 [ADR-0004](../../docs/adr/0004-procedural-ground.md)。
- 2026-12-22 样张先行：先出了 256×256 的「草地 + 斜河」四帧样张（`.scratch/topdown-scene/samples/`，看完即删）给人过目，确认「密度和对比度可以、波光要更短更碎」之后才烘全图，避免返工。
- 2026-12-22 落地：`src/town/noise.ts`（`hash2` / `smoothstep01` / `valueNoise`）、`src/town/ground-paint.ts`（`GRASS_TONES` 7 档绿、`FLOWER_COLORS` 4 色、`WATER_COLORS` 6 色、`BANK_COLORS` 4 色、`PEBBLE_COLORS` 2 色，以及 `paintGrass` / `paintStream`）；`ground-bake.ts` 删掉无缝化、平铺、颗粒那套，改成 `bakeGroundFrames()` 共用一层不含水的底子再逐帧叠溪流。`scripts/bake-ground.ts` 只收一个 `--dir`，输出 `ground-0.png` … `ground-3.png`。
- 2026-12-22 数字：四帧各 30 色（上限 64），全不透明；水面之外的像素在四帧之间逐像素一致；帧间变化占全图约 0.6%–1.5%（只在溪流范围内）；噪点指标（偏离 3×3 中值 >16）约 9%，主要来自草叶尖和路缘硬边，远低于 AI 样张那两成。
- 2026-12-22 验证：`tests/ground-bake.test.ts` 10 条全绿（其中确定性那条 20 秒，因为要烘两遍四帧），`tests/town-scene.test.ts` 换成读 `ground-0.png`，`tests/asset-library.test.ts` 放开「地面必须有 prompt」并改查 `processing`；`npm run typecheck`、`npm test`（63 条）、`npm run build` 通过。无头浏览器打开 `town.html`，控制台无报错，4 倍截图在 `.screenshots/topdown-procedural-center-4x.png`、`topdown-procedural-street-4x.png`、`topdown-procedural-stream-4x.png`。
- 2026-12-22 废弃产物：`assets/library/ground-01/` 下的 `raw.png`（AI 地表样张）、`tile.png`（无缝样张）、`ground.png`（单帧底图）已删除，manifest 的 `ground-01` 只列四帧，prompt / model / size 一并去掉。
- 2026-12-22 后续调色（[05](./05-key-art-style-lock.md)）：定稿整图 `key-art-03` 出来后，草地偏橄榄绿、溪水偏藏蓝与整图差得明显，按研究者定的「以整图为基准」把草地 7 档、水面 6 档、土路 3 档换成从整图同色系按亮度分位抽的值，四帧重烘（仍是 30 色，水面之外逐像素不变等断言全部保持）。画法与布局没动，改动只在 `ground-paint.ts` / `ground-bake.ts` 的调色常量。
- 2026-12-22 街面重画（[04c](./04c-cobblestone-street.md)）：主街与广场的 18×10 错缝长方砖换成鹅卵石铺装（行距 12、石宽 12/16/20、模板盖章、缝恒 1 px、6 档暖灰石色），四帧重烘后整图 32 色；布局常量与四帧动画机制未动。
