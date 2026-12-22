# 01: 工程骨架与 ply2d 最小渲染

**What to build:** 研究者能在浏览器打开一个像素页面，看到一块内部 320×180、整体 4 倍清晰放大的逻辑画布，由 ply2d 的场景合成画出 1 个占位精灵。这是后续所有素材、排版和动效的落脚点。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] 新建独立的场景 demo 工程（Vite + TypeScript），通过 npm 安装 ply2d 0.1.1，上游 ply2d 克隆目录保持未改动
- [x] 浏览器页面出现逻辑画布：内部像素 320×180、显示尺寸 1280×720（4 倍）、像素边缘锐利不发虚
- [x] 画布上的占位精灵由 ply2d 场景合成渲染（不是其他绘图库直接绘制）
- [x] 约定启动命令可本地运行页面，控制台无报错

## Comments

- 2026-12-22：在 `scene-demo/` 建好独立 Vite + TypeScript 工程，`ply2d@0.1.1` 从 npm 安装；`src/scene.ts` 用 `createScene(320, 180)` 合成一个体素占位小树（仅脚手架占位），`src/main.ts` 把 `scene.stage.buf32` 写入内部 320×180 的 `#scene` 画布，并按 `DISPLAY_SCALE = 4` 把显示尺寸设为 1280×720；最近邻放大的 `image-rendering: pixelated` 由 `ply2d/style.css` 的 `.ply2d-canvas` 提供。
- 验证：`npm run dev`（Vite）后浏览器打开 `http://127.0.0.1:5173/`，画布 width/height 为 320×180、显示尺寸 1280×720、计算样式为 pixelated，画面中央有非空占位精灵，控制台无报错；`npm run typecheck`、`npm test`、`npm run build` 均通过。上游 `ply2d/` 克隆保持未改动。
