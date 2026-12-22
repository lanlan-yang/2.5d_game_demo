import "ply2d/style.css";
import "./style.css";
import type { RgbaImage } from "ply2d";
import skySpriteUrl from "../assets/processed/sky/sky-01.png";
import hillsSpriteUrl from "../assets/processed/hills/hills-01.png";
import grassSpriteUrl from "../assets/processed/grass/grass-01.png";
import treeSpriteUrl from "../assets/processed/tree/tree-01.png";
import waterFrame1Url from "../assets/processed/water/water-01.png";
import waterFrame2Url from "../assets/processed/water/water-02.png";
import {
  DISPLAY_SCALE,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  WATER_FRAME_INTERVAL_MS,
  createPixelScene,
  setWaterFrame,
} from "./scene";

/** 从 URL 加载像素精灵 PNG，解码成 RGBA 像素数据，保留原始调色板与透明通道。 */
async function loadSprite(url: string): Promise<RgbaImage> {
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

/** 找到页面画布，把画布内部像素锁在 320×180，按 4 倍显示，并让 ply2d 场景合成结果上屏。 */
async function mountScene(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>("#scene");
  if (!canvas) throw new Error("找不到 #scene 画布");

  canvas.width = LOGICAL_WIDTH;
  canvas.height = LOGICAL_HEIGHT;
  canvas.style.width = `${LOGICAL_WIDTH * DISPLAY_SCALE}px`;
  canvas.style.height = `${LOGICAL_HEIGHT * DISPLAY_SCALE}px`;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持 2D 画布");

  const [skySprite, hillsSprite, grassSprite, treeSprite, waterFrame1, waterFrame2] = await Promise.all([
    loadSprite(skySpriteUrl),
    loadSprite(hillsSpriteUrl),
    loadSprite(grassSpriteUrl),
    loadSprite(treeSpriteUrl),
    loadSprite(waterFrame1Url),
    loadSprite(waterFrame2Url),
  ]);
  const waterFrames = [waterFrame1, waterFrame2];
  const scene = createPixelScene(treeSprite, waterFrames, {
    sky: skySprite,
    hills: hillsSprite,
    grass: grassSprite,
  });

  const image = ctx.createImageData(LOGICAL_WIDTH, LOGICAL_HEIGHT);
  const pixels = scene.stage.buf32;
  const frameBuffer = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength);

  const drawFrame = (frameIndex: number): void => {
    setWaterFrame(scene, frameIndex);
    scene.render();
    image.data.set(frameBuffer);
    ctx.putImageData(image, 0, 0);
  };

  let currentFrame = 0;
  drawFrame(currentFrame);
  window.setInterval(() => {
    currentFrame = (currentFrame + 1) % waterFrames.length;
    drawFrame(currentFrame);
  }, WATER_FRAME_INTERVAL_MS);
}

mountScene().catch((error: unknown) => {
  console.error(error);
});
