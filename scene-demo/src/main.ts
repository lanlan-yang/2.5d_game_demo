import "ply2d/style.css";
import "./style.css";
import type { RgbaImage } from "ply2d";
import skySpriteUrl from "../assets/processed/sky/sky-01.png";
import hillsSpriteUrl from "../assets/processed/hills/hills-01.png";
import grassSpriteUrl from "../assets/processed/grass/grass-01.png";
import tree1Url from "../assets/processed/tree/tree-01.png";
import tree2Url from "../assets/processed/tree/tree-02.png";
import tree3Url from "../assets/processed/tree/tree-03.png";
import bushUrl from "../assets/processed/bush/bush-01.png";
import clump1Url from "../assets/processed/clump/clump-01.png";
import clump2Url from "../assets/processed/clump/clump-02.png";
import clump3Url from "../assets/processed/clump/clump-03.png";
import stone1Url from "../assets/processed/stone/stone-01.png";
import stone2Url from "../assets/processed/stone/stone-02.png";
import waterFrame1Url from "../assets/processed/water/water-01.png";
import waterFrame2Url from "../assets/processed/water/water-02.png";
import {
  DISPLAY_SCALE,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  WATER_FRAME_INTERVAL_MS,
  applyPointerParallax,
  createPixelScene,
  setWaterFrame,
  stepPlantSway,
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

  const [
    sky,
    hills,
    grass,
    tree1,
    tree2,
    tree3,
    bush,
    clump1,
    clump2,
    clump3,
    stone1,
    stone2,
    water1,
    water2,
  ] = await Promise.all([
    loadSprite(skySpriteUrl),
    loadSprite(hillsSpriteUrl),
    loadSprite(grassSpriteUrl),
    loadSprite(tree1Url),
    loadSprite(tree2Url),
    loadSprite(tree3Url),
    loadSprite(bushUrl),
    loadSprite(clump1Url),
    loadSprite(clump2Url),
    loadSprite(clump3Url),
    loadSprite(stone1Url),
    loadSprite(stone2Url),
    loadSprite(waterFrame1Url),
    loadSprite(waterFrame2Url),
  ]);
  const waterFrames = [water1, water2];
  const scene = createPixelScene({
    sky,
    hills,
    grass,
    trees: [tree1, tree2, tree3],
    bush,
    clumps: [clump1, clump2, clump3],
    stones: [stone1, stone2],
    waterFrames,
  });

  const image = ctx.createImageData(LOGICAL_WIDTH, LOGICAL_HEIGHT);
  const pixels = scene.stage.buf32;
  const frameBuffer = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength);

  let currentFrame = 0;
  let pointerX = 0;
  let pointerY = 0;

  const drawFrame = (): void => {
    scene.render();
    image.data.set(frameBuffer);
    ctx.putImageData(image, 0, 0);
  };

  // 鼠标相对画布中心的归一化位置（-1..1）驱动多层视差；移到画布外时夹在边缘。
  window.addEventListener("pointermove", (event) => {
    const rect = canvas.getBoundingClientRect();
    pointerX = Math.max(-1, Math.min(1, (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)));
    pointerY = Math.max(-1, Math.min(1, (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)));
    applyPointerParallax(scene, pointerX, pointerY);
  });

  setWaterFrame(scene, currentFrame);
  drawFrame();
  canvas.dataset.sceneReady = "true";

  // 一个轻量动画循环同时驱动轻动效：溪水按固定间隔切帧，植物按时间微摆，鼠标视差只改实体偏移。
  let lastTimeMs = 0;
  let elapsedSeconds = 0;
  let nextWaterSwitchMs = performance.now() + WATER_FRAME_INTERVAL_MS;
  const animate = (nowMs: number): void => {
    const dt = lastTimeMs === 0 ? 0 : Math.min((nowMs - lastTimeMs) / 1000, 0.1);
    lastTimeMs = nowMs;
    elapsedSeconds += dt;
    if (nowMs >= nextWaterSwitchMs) {
      currentFrame = (currentFrame + 1) % waterFrames.length;
      setWaterFrame(scene, currentFrame);
      nextWaterSwitchMs = nowMs + WATER_FRAME_INTERVAL_MS;
    }
    stepPlantSway(scene, elapsedSeconds, dt);
    applyPointerParallax(scene, pointerX, pointerY);
    drawFrame();
    window.requestAnimationFrame(animate);
  };
  window.requestAnimationFrame(animate);
}

mountScene().catch((error: unknown) => {
  console.error(error);
});
