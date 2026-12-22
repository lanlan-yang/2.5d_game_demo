import "ply2d/style.css";
import "./style.css";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, createPixelScene } from "./scene";

/** 找到页面画布，把画布内部像素锁在 320×180，并让 ply2d 场景合成结果上屏。 */
function mountScene(): void {
  const canvas = document.querySelector<HTMLCanvasElement>("#scene");
  if (!canvas) throw new Error("找不到 #scene 画布");

  canvas.width = LOGICAL_WIDTH;
  canvas.height = LOGICAL_HEIGHT;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持 2D 画布");

  const scene = createPixelScene();
  scene.render();

  const image = ctx.createImageData(LOGICAL_WIDTH, LOGICAL_HEIGHT);
  image.data.set(new Uint8ClampedArray(scene.stage.buf32.buffer));
  ctx.putImageData(image, 0, 0);

  // 暴露给调试与后续页面快照测试使用
  (window as unknown as { __scene?: unknown }).__scene = scene;
}

mountScene();
