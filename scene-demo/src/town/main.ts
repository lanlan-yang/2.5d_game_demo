import "ply2d/style.css";
import "../style.css";
import type { RgbaImage } from "ply2d";
import groundUrl from "../../assets/library/ground-01/ground.png";
import { stepCameraPan } from "./camera";
import { DISPLAY_SCALE, LOGICAL_HEIGHT, LOGICAL_WIDTH } from "./constants";
import { attachKeyboardPanInput } from "./input";
import { createTownScene, renderTown } from "./scene";

/** 单帧最大步进秒数：切回标签页时不让相机一下跳出很远。 */
const MAX_FRAME_SECONDS = 0.1;

/** 从 URL 加载地面底图 PNG，解码成 RGBA 像素数据。 */
async function loadGround(url: string): Promise<RgbaImage> {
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
 * 按窗口大小挑画布的显示尺寸：优先用不超过 4 倍的整数倍保证像素锐利；
 * 窗口比 4 倍还小时降一档；连 1 倍都放不下才退回等比缩小，避免画面被裁切。
 */
function fitCanvas(canvas: HTMLCanvasElement): void {
  const fitW = Math.floor(window.innerWidth / LOGICAL_WIDTH);
  const fitH = Math.floor(window.innerHeight / LOGICAL_HEIGHT);
  const integerScale = Math.min(DISPLAY_SCALE, fitW, fitH);
  const scale =
    integerScale >= 1
      ? integerScale
      : Math.min(window.innerWidth / LOGICAL_WIDTH, window.innerHeight / LOGICAL_HEIGHT);
  canvas.style.width = `${Math.floor(LOGICAL_WIDTH * scale)}px`;
  canvas.style.height = `${Math.floor(LOGICAL_HEIGHT * scale)}px`;
}

/** 找到页面画布，锁定内部像素 320×180，把俯视小镇的每一帧合成结果写上去。 */
async function mountTown(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>("#scene");
  if (!canvas) throw new Error("找不到 #scene 画布");

  canvas.width = LOGICAL_WIDTH;
  canvas.height = LOGICAL_HEIGHT;
  fitCanvas(canvas);
  window.addEventListener("resize", () => fitCanvas(canvas));

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持 2D 画布");

  // 地面底图加载失败时退回草地纯色，相机和输入照常可用。
  let ground: RgbaImage | undefined;
  try {
    ground = await loadGround(groundUrl);
  } catch (error) {
    console.warn("地面底图加载失败，退回草地纯色", error);
  }

  const scene = createTownScene();
  const panInput = attachKeyboardPanInput();

  const image = ctx.createImageData(LOGICAL_WIDTH, LOGICAL_HEIGHT);
  const pixels = scene.stage.buf32;
  const frameBuffer = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength);

  const drawFrame = (): void => {
    renderTown(scene, ground);
    image.data.set(frameBuffer);
    ctx.putImageData(image, 0, 0);
  };

  drawFrame();
  canvas.dataset.sceneReady = "true";

  let lastTimeMs = 0;
  const animate = (nowMs: number): void => {
    const dt = lastTimeMs === 0 ? 0 : Math.min((nowMs - lastTimeMs) / 1000, MAX_FRAME_SECONDS);
    lastTimeMs = nowMs;
    // 场景合成内部按 camera.quantizedOrigin 取整，亚像素的相机位置不会落到画布上。
    stepCameraPan(scene.camera, panInput.input, dt);
    drawFrame();
    window.requestAnimationFrame(animate);
  };
  window.requestAnimationFrame(animate);
}

mountTown().catch((error: unknown) => {
  console.error(error);
});
