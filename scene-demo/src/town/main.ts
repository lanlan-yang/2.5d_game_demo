import "ply2d/style.css";
import "../style.css";
import type { RgbaImage } from "ply2d";
import bridgeSpriteUrl from "../../assets/library/bridge-01/sprite.png";
import bushSpriteUrl from "../../assets/library/bush-02/sprite.png";
import fenceSpriteUrl from "../../assets/library/fence-01/sprite.png";
import flowerSpriteUrl from "../../assets/library/flower-01/sprite.png";
import groundFrame0Url from "../../assets/library/ground-01/ground-0.png";
import groundFrame1Url from "../../assets/library/ground-01/ground-1.png";
import groundFrame2Url from "../../assets/library/ground-01/ground-2.png";
import groundFrame3Url from "../../assets/library/ground-01/ground-3.png";
import house01SpriteUrl from "../../assets/library/house-01/sprite.png";
import house02SpriteUrl from "../../assets/library/house-02/sprite.png";
import lanternSpriteUrl from "../../assets/library/lantern-01/sprite.png";
import mapleSpriteUrl from "../../assets/library/maple-01/sprite.png";
import sakuraSpriteUrl from "../../assets/library/sakura-01/sprite.png";
import stoneSpriteUrl from "../../assets/library/stone-04/sprite.png";
import stoneVoxelUrl from "../../assets/library/stone-04/voxel.png";
import toriiSpriteUrl from "../../assets/library/torii-01/sprite.png";
import treeSpriteUrl from "../../assets/library/tree-04/sprite.png";
import wellSpriteUrl from "../../assets/library/well-01/sprite.png";
import { stepCameraPan } from "./camera";
import { createStagePresenter, loadRgbaImage } from "./canvas";
import { DISPLAY_SCALE, LOGICAL_HEIGHT, LOGICAL_WIDTH } from "./constants";
import { attachKeyboardPanInput } from "./input";
import { TOWN_ASSET_IDS, type TownAssetId } from "./layout";
import type { TownPropImages } from "./props";
import { createTownScene, populateTownLayout, renderTown } from "./scene";

/** 单帧最大步进秒数：切回标签页时不让相机一下跳出很远。 */
const MAX_FRAME_SECONDS = 0.1;

/** 水面切帧间隔：四帧循环，约 7 帧/秒，波纹向下游走得不紧不慢。 */
const WATER_FRAME_INTERVAL_MS = 140;

/** 地面底图的四帧：草地、石板与岸线逐像素相同，只有水面波纹相位不同。 */
const GROUND_FRAME_URLS = [
  groundFrame0Url,
  groundFrame1Url,
  groundFrame2Url,
  groundFrame3Url,
];

/** 13 件素材的浏览器资源地址；石头另带体素烘焙版 voxel.png，其余只有单层 sprite.png。 */
const TOWN_SPRITE_URLS: Record<TownAssetId, { sprite: string; voxel?: string }> = {
  "house-01": { sprite: house01SpriteUrl },
  "house-02": { sprite: house02SpriteUrl },
  "torii-01": { sprite: toriiSpriteUrl },
  "sakura-01": { sprite: sakuraSpriteUrl },
  "maple-01": { sprite: mapleSpriteUrl },
  "tree-04": { sprite: treeSpriteUrl },
  "bush-02": { sprite: bushSpriteUrl },
  "well-01": { sprite: wellSpriteUrl },
  "lantern-01": { sprite: lanternSpriteUrl },
  "bridge-01": { sprite: bridgeSpriteUrl },
  "fence-01": { sprite: fenceSpriteUrl },
  "stone-04": { sprite: stoneSpriteUrl, voxel: stoneVoxelUrl },
  "flower-01": { sprite: flowerSpriteUrl },
};

/** 把 13 件素材的单层精灵与石头的体素烘焙版一起加载好，按素材 id 交给排版表使用。 */
async function loadTownSprites(): Promise<Record<TownAssetId, TownPropImages>> {
  const entries = await Promise.all(
    TOWN_ASSET_IDS.map(async (asset) => {
      const urls = TOWN_SPRITE_URLS[asset];
      const [sprite, voxel] = await Promise.all([
        loadRgbaImage(urls.sprite),
        // 体素烘焙图读取失败时退回单层精灵，不让一件小道具拖垮整个场景。
        urls.voxel
          ? loadRgbaImage(urls.voxel).catch((error: unknown) => {
              console.warn("体素烘焙图加载失败，退回单层精灵", error);
              return undefined;
            })
          : Promise.resolve(undefined),
      ]);
      const images: TownPropImages = {
        // 只有带体素烘焙图的石头算四视图路线，其余按单层 sprite 解析；与 manifest 结论一致。
        volumeSource: voxel ? "four-view" : "sprite",
        sprite,
        voxel,
      };
      return [asset, images] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<TownAssetId, TownPropImages>;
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

  // 地面底图加载失败时退回草地纯色，相机和输入照常可用；只加载成功几帧也能照常播。
  const frames: RgbaImage[] = [];
  for (const url of GROUND_FRAME_URLS) {
    try {
      frames.push(await loadRgbaImage(url));
    } catch (error) {
      console.warn("地面底图有一帧加载失败，跳过该帧", error);
    }
  }

  const sprites = await loadTownSprites();
  const scene = createTownScene();
  populateTownLayout(scene, sprites);
  const panInput = attachKeyboardPanInput();
  const present = createStagePresenter(canvas);

  let currentFrame = 0;
  const drawFrame = (): void => {
    renderTown(scene, frames.length > 0 ? frames[currentFrame % frames.length] : undefined);
    present(scene.stage);
  };

  drawFrame();
  canvas.dataset.sceneReady = "true";

  let lastTimeMs = 0;
  let nextWaterSwitchMs = performance.now() + WATER_FRAME_INTERVAL_MS;
  const animate = (nowMs: number): void => {
    const dt = lastTimeMs === 0 ? 0 : Math.min((nowMs - lastTimeMs) / 1000, MAX_FRAME_SECONDS);
    lastTimeMs = nowMs;
    // 场景合成内部按 camera.quantizedOrigin 取整，亚像素的相机位置不会落到画布上。
    stepCameraPan(scene.camera, panInput.input, dt);
    if (nowMs >= nextWaterSwitchMs) {
      currentFrame = (currentFrame + 1) % GROUND_FRAME_URLS.length;
      nextWaterSwitchMs = nowMs + WATER_FRAME_INTERVAL_MS;
    }
    drawFrame();
    window.requestAnimationFrame(animate);
  };
  window.requestAnimationFrame(animate);
}

mountTown().catch((error: unknown) => {
  console.error(error);
});
