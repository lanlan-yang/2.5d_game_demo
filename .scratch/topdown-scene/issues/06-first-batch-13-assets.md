# 06: 首批 13 件素材

**What to build:** 以定稿整图为参考，逐件生成首批 13 件素材并像素化入库：瓦顶主屋 80×72、木屋 64×64、鸟居 48×40、樱花树 48×64、枫树 48×64、绿树 40×56、灌木 24×20、水井 24×24、石灯笼 16×24、木桥 48×16、栅栏段 16×16（可平铺）、石头 16×12、花草 16×16。两栋建筑用 `pro`，其余用 `flash`；单件用最近邻降采样、量化 32 色、保留透明通道，`volumeSource` 一律先填 `sprite`（07 票会把四件改成 `four-view`）。

**Blocked by:** 05 整图定风格

**Status:** done

- [x] 13 件素材全部生成、像素化入库，每件一张透明背景 PNG，尺寸与上表一致或按整格收边
- [x] 四视图需要的四件（石灯笼、石头、水井、木桥）同时生成 2×2 四视图模型表，纯洋红底、四格同比例，暂不进场景
- [x] manifest 补齐 prompt、模型、尺寸、`files`、`volumeSource`
- [x] 13 件的色板与定稿整图对照一遍：屋顶、木料、樱花、枫叶四组颜色不漂移
- [x] 测试：13 件素材 id 齐全、每条都有 prompt/model/size、`files` 路径真实存在
- [x] 4 倍放大逐件目检：轮廓干净、无洋红残留、无半透明杂边

## Comments

- 2026-12-22 生成：13 件单件 + 4 张四视图模型表全部走本机 `byted-ark-seedream-skill` 的 `generate.js`，以 `key-art-03` 为参考图（先压到 320×180 JPEG 再转 Base64 Data URI，避开 Windows 命令行长度上限）。两栋房屋 `--model pro`（实际 `doubao-seedream-5.0-pro`），其余 `--model flash`（`doubao-seedream-5-0-flash`）；每次请求 1 张、`--optimize false --watermark false --offline-models`，未自动重试。单件原图存 `assets/library/<id>/raw.png`，四视图模型表存 `views-raw.png`，prompt 原文、实际模型、尺寸与来源都进了 manifest。
- 2026-12-22 像素化：单件统一走 `npm run process:asset` 的 `--key ff00ff --downsample nearest --max-colors 32`，保留透明通道，输出尺寸记在 `processing.outputWidth/Height`。一般件容差 48；樱花树 135——樱花的亮粉（R=B≈255、G≈205）与洋红底的洋红偏向只差 2，容差 48 会把整片树冠抠空，135 能保住树冠又抠净底；花草这类细叶素材仍用 48，调高会把叶片之间的洋红晕一起抠掉、缩到 16 px 后只剩几粒花心。
- 2026-12-22 输出尺寸：house-01 72×72、house-02 62×64、torii-01 45×40、sakura-01 48×62、maple-01 48×61、tree-04 40×52、bush-02 24×20、well-01 22×24、lantern-01 14×24、bridge-01 40×16、fence-01 16×7、stone-04 16×12、flower-01 16×13；都在目标框内，按对象实际轮廓收边。
- 2026-12-22 四视图：石灯笼、石头、水井、木桥各生成一张 1024×1024 的 2×2 模型表，纯洋红底、四格同比例，原图不拆分、不雕刻，`volumeSource` 仍记 `sprite`，`viewSheet.gateStatus` 记 `pending`，等 07 票过 `npm run check:views`。**给 07 票的风险记号**：水井 TOP 格只有石井圈、没有木架，四格比例一致但语义不完整；木桥 TOP 格偏 3/4 视角。这两件很可能被闸门判失败并回退 `sprite`。
- 2026-12-22 目检：生成 4 倍接触表逐件看，轮廓干净、造型可辨；脚本复核 13 件均无半透明像素（alpha 只有 0/255）、无离 `#FF00FF` 80 以内的洋红残留、每件 ≤32 色。栅栏横向平铺 3 段接缝连续；主屋 8 倍下的深色竖线是瓦缝暗色，不是透明洞。水井第一次生成的吊桶位置出现一块亮粉方块，按「失败不自动重试」记一笔后人工重生成了一次，第二次是深棕木桶。
- 2026-12-22 色板：对照 `key-art-03` 的六组色板，屋顶主色最近距离 11–29、木料主色 9–32；樱花主粉 19–33、枫叶主橙红 26–40；高光比整图色板亮一档但色相不漂移。鸟居朱红不在六组里，按参考图单独取色，没有硬套枫叶/木料色。
- 2026-12-22 测试：`tests/asset-library.test.ts` 把 13 件占位断言换成生成后的断言——id、状态、`volumeSource`、prompt/model/size、`files`、`processing` 参数、四视图 `viewSheet`；新增逐件解码精灵的完整性检查（非空、无半透明、无洋红残留、≤32 色）和四张模型表的原分辨率 + 洋红底检查。`npm test`、`npm run typecheck`、`npm run build` 全绿。
