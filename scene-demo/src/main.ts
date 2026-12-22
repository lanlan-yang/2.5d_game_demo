import "ply2d/style.css";
import "./style.css";
import { DISPLAY_SCALE, LOGICAL_HEIGHT, LOGICAL_WIDTH, createPixelScene } from "./scene";

/** 找到页面画布，把画布内部像素锁在 320×180，按 4 倍显示，并让 ply2d 场景合成结果上屏。 */
function mountScene(): void {
  const canvas = document.querySelector<HTMLCanvasElement>("#scene");
  if (!canvas) throw new Error("找不到 #scene 画布");

  canvas.width = LOGICAL_WIDTH;
  canvas.height = LOGICAL_HEIGHT;
  canvas.style.width = `${LOGICAL_WIDTH * DISPLAY_SCALE}px`;
  canvas.style.height = `${LOGICAL_HEIGHT * DISPLAY_SCALE}px`;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持 2D 画布");

  const scene = createPixelScene();
  scene.render();

  const image = ctx.createImageData(LOGICAL_WIDTH, LOGICAL_HEIGHT);
  const pixels = scene.stage.buf32;
  image.data.set(new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength));
  ctx.putImageData(image, 0, 0);
}

mountScene();
