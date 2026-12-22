# 02: 整图草稿定风格

**What to build:** 研究者能拿到 2 张用 Seedream flash 模型生成的 16-bit 像素风整图草稿（清晨柔光、俯视 3/4 视角、蜿蜒小溪、两岸草地野花、大树与灌木），从两张里挑 1 张定为整图，并能在 manifest 里查到它们是怎么生成的。

**Blocked by:** 01 工程骨架与 ply2d 最小渲染

**Status:** ready-for-agent

- [x] API Key 从本地 `.env` 的 `ARK_API_KEY` 注入运行环境，不出现在代码与文档中
- [x] 用 flash 模型生成 2 张整图草稿，画面符合：16-bit 像素风、俯视 3/4、清晨柔和绿意、小溪蜿蜒贯穿、两岸草地野花、几棵大树与灌木；每次请求只出 1 张、不自动重试
- [x] 草稿保存到原始素材目录，manifest 记录 prompt、模型、尺寸、来源
- [x] 用户从 2 张里选定 1 张，manifest 中标为定稿整图

## Comments

- 2026-12-22：用本机 `byted-ark-seedream-skill` 的 `generate.js`（`--model flash`，即 `doubao-seedream-5-0-flash`）分两次请求各生成 1 张整图草稿，`--size 1920x1080 --output_format png --optimize false --watermark false`，未自动重试。`ARK_API_KEY` 仅在运行命令时从本地 `.env` 读入进程环境变量，未写入代码或文档。两张草稿保存为 `scene-demo/assets/original/key-art/key-art-01.png`、`key-art-02.png`，元数据记在 `scene-demo/assets/manifest.json`。用户查看后选定草稿 01；manifest 已把 `key-art-01` 标为 `canonical` 并把顶层 `keyArt` 指向它，`key-art-02` 标为 `not-selected`。
