# 05: 整图定风格

**What to build:** 出 2 张俯视小镇的**整图**草稿供研究者挑一张，作为首批 13 件单件的参考图和色板基准。整图用 `flash`，prompt 要写清正俯视、地面铺满、无天空、日式小镇、樱花与枫叶分区、16-bit 像素风。整图只做风格参考，不直接进场景，也不拿真实星露谷截图当参考图。

**Blocked by:** 04 地面底图烘焙

**Status:** done

- [x] 两张整图草稿生成完毕，记录 prompt、模型、尺寸进 manifest
- [x] 研究者挑定一张，`status` 标 `canonical`，另一张标 `not-selected`
- [x] 从选中的整图里抄出色板（草地、水面、屋顶、木料、樱花、枫叶）写进素材库记录，供 06 票逐件对齐
- [x] 整图与地面底图并排看一遍：色板不打架，溪流走向与构图不矛盾

## Comments

- 2026-12-22：整图沿用第一版流程（先草稿后定稿、不自动重试），区别是这次只做风格参考，不参与构图复刻。
- 2026-12-22 生成：两张草稿都走本机 `byted-ark-seedream-skill` 的 `generate.js`，`--model flash`（`doubao-seedream-5-0-flash`）、`--size 1920x1080 --output_format png --optimize false --watermark false`，各请求 1 张、未自动重试，纯文生图不带参考图。prompt 都写死了「正俯视、地面铺满、无天空、日式小镇、樱花与枫叶分区、16-bit 像素风」，并按 `ground-layout.ts` 的溪流走向（上方偏右 → 下方偏左）和分区（东岸北部主街、东岸南部樱花道与鸟居、西岸枫林）描述构图。产物落在素材库 `assets/library/key-art-03/`、`key-art-04/` 的 `raw.png`，prompt 原文、模型、尺寸、来源写进 manifest。
- 2026-12-22 定稿：研究者选 `key-art-03`（清晨柔光、构图疏朗，主屋＋木屋沿石板主街、樱花集中在东岸南部与鸟居周围），manifest 标 `canonical`；`key-art-04` 标 `not-selected`。两张都加 `scene: "topdown-town"`，第一版两张整图标 `scene: "pixel-scene"`，每个场景只留一张定稿整图。
- 2026-12-22 色板：按色相把 `key-art-03` 分区，再在各区按亮度分位取暗到亮的代表色（每档是分位桶内的平均色），六组写进 manifest 的 `palette`：草地 `#57761e`–`#c7d122` 七档、水面 `#254a54`/`#149bb3`/`#16a9bd`/`#44cadc`/`#1b86a0`/`#dcf1f8` 六档、屋顶 `#2b444b`–`#6ca48c`、木料 `#5b2314`–`#8c4324`、樱花 `#fba3d3`–`#fbd4eb`、枫叶 `#934b24`–`#f4631b`；草地与水面两组与 `ground-paint.ts` 的 `GRASS_TONES` / `WATER_COLORS` 一一对应，06 票可以直接照抄。取值方法、分组规则与另外抽的土路三档记在 `assets/library/key-art-03/notes.md`。
- 2026-12-22 地面调色：并排看发现地面草地偏橄榄绿、溪水偏藏蓝，与整图的黄绿草地、亮青溪水差得明显。研究者定了「以整图为基准」，于是把草地 7 档、水面 6 档、土路 3 档都换成从 `key-art-03` 同色系抽的值（石板、岸线、碎石不动），重跑 `npm run bake:ground` 覆盖四帧，仍是 30 色；manifest 的 `ground-01.processing.toneSource` 记成 `key-art-03`。研究者看 4 倍特写后确认保留新调色。取舍补进 ADR-0004。
- 2026-12-22 构图核对：溪流北偏东 → 南偏西斜穿、木桥在地图中段、东岸北部石板主街与广场、东岸南部樱花道与鸟居、西岸枫林，两张草稿都与 `ground-layout.ts` 的坐标不矛盾。
- 2026-12-22 验证：`tests/asset-library.test.ts` 新增两条——俯视小镇只有一张 `canonical` 整图、顶层 `keyArt["topdown-town"]` 指向它、六组色板齐全（每组 ≥3 个 `#rrggbb`）、其余草稿标 `not-selected`；`ground-01.processing.toneSource` 为 `key-art-03`。`tests/ground-bake.test.ts` 的四帧确定性对比重烘后依旧通过（30 色）。
- 2026-12-22 两轴审查修正：色板补齐成与代码常量一致的 7 档草地、6 档水面，落选整图的色板断言放宽成「其余草稿一律 `not-selected`」，顶层 `keyArt` 从单值改成按场景的映射（`pixel-scene` → `key-art-01`、`topdown-town` → `key-art-03`），`notes.md` 补上土路三档与「分位平均色」的说明，ADR-0004 修正「改观感只动 `ground-paint.ts`」的说法（土路与石板常量在 `ground-bake.ts`）。
- 2026-12-22 街面样式：研究者看过地面底图后提出「石板街的形状样式想换成参考图的圆形石头」，并且要求先调研再动。这件事不在本票范围内，另开 [04c](./04c-cobblestone-street.md) 处理（含调研文档与四帧重烘），本票的色板基准保持不变。
