import "ply2d/style.css";
import "../style.css";
import type { RgbaImage } from "ply2d";
import bridgeSpriteUrl from "../../assets/library/bridge-01/sprite.png";
import groundFrameUrl from "../../assets/library/ground-01/ground-0.png";
import lanternSpriteUrl from "../../assets/library/lantern-01/sprite.png";
import stoneSpriteUrl from "../../assets/library/stone-04/sprite.png";
import stoneVoxelUrl from "../../assets/library/stone-04/voxel.png";
import wellSpriteUrl from "../../assets/library/well-01/sprite.png";
import { DISPLAY_SCALE, LOGICAL_HEIGHT, LOGICAL_WIDTH } from "./constants";
import {
  createTownPropCache,
  resolveTownPropSprite,
  type TownPropImages,
  type TownVolumeSource,
} from "./props";
import { createTownScene, renderTown } from "./scene";

/** 预览里的一件小道具：单层精灵必有，体素烘焙图只有通过闸门的件才有。 */
interface PreviewProp {
  id: string;
  volumeSource: TownVolumeSource;
  spriteUrl: string;
  voxelUrl?: string;
}

/** 四件四视图小件；石头通过了闸门带 voxel.png，其余三件只有单层精灵。 */
const PREVIEW_PROPS: PreviewProp[] = [
  { id: "lantern-01", volumeSource: "sprite", spriteUrl: lanternSpriteUrl },
  { id: "stone-04", volumeSource: "four-view", spriteUrl: stoneSpriteUrl, voxelUrl: stoneVoxelUrl },
  { id: "well-01", volumeSource: "sprite", spriteUrl: wellSpriteUrl },
  { id: "bridge-01", volumeSource: "sprite", spriteUrl: bridgeSpriteUrl },
];

/** 四列横坐标（逻辑画布屏幕像素）：上排单层、下排场景实际版本都按同一列对齐。 */
const COLUMN_X = [44, 108, 176, 268];
/** 上排单层精灵的底边行号与下排实际版本的底边行号。 */
const SINGLE_ROW_Y = 88;
const RESOLVED_ROW_Y = 162;
/** 预览取景的相机中心：主街与广场交界，草地、石板与土路都在画面里。 */
const PREVIEW_CAMERA = { x: 760, y: 120 };

/** 从 URL 加载 PNG 并解码成 RGBA 像素数据。 */
async function loadImage(url: string): Promise<RgbaImage> {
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

/** 把逻辑画布按 4 倍整数放大显示，保持像素边缘锐利。 */
function fitPreviewCanvas(canvas: HTMLCanvasElement): void {
  canvas.style.width = `${LOGICAL_WIDTH * DISPLAY_SCALE}px`;
  canvas.style.height = `${LOGICAL_HEIGHT * DISPLAY_SCALE}px`;
}

/**
 * 把四件小道具摆进俯视小镇场景：上排全是单层 sprite.png，下排是场景实际会用的版本。
 * 两排都走 resolveTownPropSprite，所以体素图缺失时自动退回单层，不会在场景里留空白。
 */
async function mountPropsPreview(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>("#scene");
  if (!canvas) throw new Error("找不到 #scene 画布");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持 2D 画布");
  canvas.width = LOGICAL_WIDTH;
  canvas.height = LOGICAL_HEIGHT;
  fitPreviewCanvas(canvas);

  const [ground, ...sprites] = await Promise.all([
    loadImage(groundFrameUrl),
    ...PREVIEW_PROPS.map((prop) => loadImage(prop.spriteUrl)),
  ]);
  const voxels = await Promise.all(
    PREVIEW_PROPS.map(async (prop) => (prop.voxelUrl ? loadImage(prop.voxelUrl) : undefined)),
  );

  const scene = createTownScene();
  scene.camera.snap(PREVIEW_CAMERA.x, PREVIEW_CAMERA.y);

  PREVIEW_PROPS.forEach((definition, index) => {
    const sprite = sprites[index];
    const images: TownPropImages = {
      volumeSource: definition.volumeSource,
      sprite,
      voxel: voxels[index],
    };
    const single = resolveTownPropSprite({ volumeSource: "sprite", sprite });
    const resolved = resolveTownPropSprite(images);
    const screenX = COLUMN_X[index];

    const singleWorld = scene.camera.unproject(screenX, SINGLE_ROW_Y, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    scene.add({
      id: `${definition.id}-single`,
      cache: createTownPropCache(single),
      x: singleWorld[0],
      y: singleWorld[1],
      z: 0,
      shadow: false,
    });

    const resolvedWorld = scene.camera.unproject(screenX, RESOLVED_ROW_Y, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    scene.add({
      id: `${definition.id}-resolved`,
      cache: createTownPropCache(resolved),
      x: resolvedWorld[0],
      y: resolvedWorld[1],
      z: 0,
      shadow: false,
    });
  });

  renderTown(scene, ground);
  const image = ctx.createImageData(LOGICAL_WIDTH, LOGICAL_HEIGHT);
  const pixels = scene.stage.buf32;
  image.data.set(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength));
  ctx.putImageData(image, 0, 0);
  canvas.dataset.sceneReady = "true";
}

mountPropsPreview().catch((error: unknown) => {
  console.error(error);
});
