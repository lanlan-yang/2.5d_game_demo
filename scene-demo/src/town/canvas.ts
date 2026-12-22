/**
 * 俯视小镇浏览器侧的画布工具：加载 RGBA 素材、把场景 stage 的像素写回页面 canvas。
 */
import type { RgbaImage, Stage } from "ply2d";

/** 从 URL 加载 PNG 并解码成 RGBA 像素数据，供地面帧与精灵共用。 */
export async function loadRgbaImage(url: string): Promise<RgbaImage> {
  const image = new Image();
  image.src = url;
  await image.decode();

  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持 2D 画布");
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, data: pixels.data };
}

/**
 * 创建一个把 stage 像素写回页面 canvas 的展示函数。
 * 复用同一份 ImageData，逐帧只做像素拷贝，适合动画循环里反复调用。
 */
export function createStagePresenter(canvas: HTMLCanvasElement): (stage: Stage) => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持 2D 画布");
  const image = ctx.createImageData(canvas.width, canvas.height);
  return (stage) => {
    const pixels = stage.buf32;
    image.data.set(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength));
    ctx.putImageData(image, 0, 0);
  };
}
