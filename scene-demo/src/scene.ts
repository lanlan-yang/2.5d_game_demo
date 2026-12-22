import { packRgba, type RgbaImage, type TurntableCache } from "ply2d";
import { createTurntableCache } from "ply2d/cache";
import { createScene, type Scene } from "ply2d/scene";

/** 逻辑画布的内部像素宽度。 */
export const LOGICAL_WIDTH = 320;

/** 逻辑画布的内部像素高度。 */
export const LOGICAL_HEIGHT = 180;

/** 显示时相对逻辑画布的整数放大倍数。 */
export const DISPLAY_SCALE = 4;

/** 场景默认俯视角 squash，把世界纵坐标换算到屏幕像素时使用。 */
export const SCENE_SQUASH = 0.68;

/** 场景底色：清晨柔和绿意；环境底图铺满后只作为兜底。 */
export const BACKGROUND_COLOR = packRgba(206, 230, 196);

/** 远景山丘底边（含该行）在逻辑画布上的屏幕纵坐标；下半部分会被草地遮住，形成前后层次。 */
export const HILLS_BOTTOM_Y = 90;

/** 大树单件在场景里的世界横坐标（锚点为树根中心）。 */
export const TREE_X = -56;

/** 大树单件在场景里的世界纵坐标，配合默认俯视角 squash 落到画面下部的草地上。 */
export const TREE_Y = 44;

/** 溪水单件在场景里的世界横坐标（锚点为底边中心），靠右下摆放，避开左侧大树。 */
export const WATER_X = 70;

/** 溪水单件在场景里的世界纵坐标，落到画面底部。 */
export const WATER_Y = 122;

/** 溪水两帧交替的间隔毫秒数，约 3 fps。 */
export const WATER_FRAME_INTERVAL_MS = 333;

/** 溪水帧实体 id 前缀。 */
const WATER_ID_PREFIX = "water-";

/** 环境背景层精灵：天空、远景山丘、草地，都垫在树和溪水之后。 */
export interface EnvironmentSprites {
  sky: RgbaImage;
  hills: RgbaImage;
  grass: RgbaImage;
}

/** 精灵缓存锚点，默认取底边中心；背景层需要左上角锚点。 */
export interface SpriteAnchor {
  anchorX: number;
  anchorY: number;
}

/**
 * 把处理后的 2D 像素精灵包成 ply2d 转台缓存：烘焙一次、不描边，
 * 默认锚点取精灵底边中心，让精灵像素按 1:1 逻辑像素落到 320×180 网格上。
 */
export function createSpriteCache(sprite: RgbaImage, anchor?: SpriteAnchor): TurntableCache {
  const anchorX = anchor?.anchorX ?? sprite.width >> 1;
  const anchorY = anchor?.anchorY ?? sprite.height - 1;
  const size = Math.max(sprite.width, sprite.height);
  return createTurntableCache(
    (stage) => {
      for (let y = 0; y < sprite.height; y++) {
        for (let x = 0; x < sprite.width; x++) {
          const i = (y * sprite.width + x) * 4;
          const alpha = sprite.data[i + 3];
          if (alpha === 0) continue;
          const color = packRgba(sprite.data[i], sprite.data[i + 1], sprite.data[i + 2], alpha);
          stage.setPixel(x, y, color, 0);
        }
      }
    },
    { steps: 1, size, anchorX, anchorY, outline: false },
  );
}

/** 背景层使用左上角锚点，这里把屏幕左上角坐标换算成 ply2d 世界坐标；负的世界 y 让背景排在树和溪水之后。 */
function backdropPosition(screenX: number, screenY: number): { x: number; y: number } {
  return {
    x: screenX - LOGICAL_WIDTH / 2,
    y: (screenY - LOGICAL_HEIGHT / 2) / SCENE_SQUASH,
  };
}

/** 添加一层左上角对齐屏幕坐标的背景精灵。 */
function addBackdrop(scene: Scene, id: string, sprite: RgbaImage, screenX: number, screenY: number): void {
  const { x, y } = backdropPosition(screenX, screenY);
  scene.add({
    id,
    cache: createSpriteCache(sprite, { anchorX: 0, anchorY: 0 }),
    x,
    y,
    z: 0,
    shadow: false,
  });
}

/**
 * 创建 320×180 的 ply2d 场景，按天空 → 远景山丘 → 草地 → 树 → 溪水的顺序放入精灵
 * （溪水默认只显示第一帧）。调用方通过 `scene.render()` 触发场景合成，把结果写进 `scene.stage`；
 * 溪水帧切换用 `setWaterFrame`。
 */
export function createPixelScene(
  treeSprite: RgbaImage,
  waterFrames: RgbaImage[],
  environment: EnvironmentSprites,
): Scene {
  const scene = createScene(LOGICAL_WIDTH, LOGICAL_HEIGHT, {
    background: BACKGROUND_COLOR,
    squash: SCENE_SQUASH,
  });
  addBackdrop(scene, "sky-01", environment.sky, 0, 0);
  // 山丘底边行号含端点，所以上边缘 = 底边 - 高度 + 1；底边以下的部分会被草地遮住。
  addBackdrop(scene, "hills-01", environment.hills, 0, HILLS_BOTTOM_Y - environment.hills.height + 1);
  addBackdrop(scene, "grass-01", environment.grass, 0, LOGICAL_HEIGHT - environment.grass.height);
  scene.add({
    id: "tree-01",
    cache: createSpriteCache(treeSprite),
    x: TREE_X,
    y: TREE_Y,
    z: 0,
    shadow: false,
  });
  waterFrames.forEach((frame, index) => {
    scene.add({
      id: `${WATER_ID_PREFIX}${String(index + 1).padStart(2, "0")}`,
      cache: createSpriteCache(frame),
      x: WATER_X,
      y: WATER_Y,
      z: 0,
      shadow: false,
      visible: index === 0,
    });
  });
  return scene;
}

/**
 * 切换到指定序号的溪水帧：只让该帧的溪水实体可见，其余帧隐藏。
 * 需要先用 `createPixelScene` 传入溪水帧；序号越界时抛 RangeError。
 */
export function setWaterFrame(scene: Scene, frameIndex: number): void {
  // Map 保持插入顺序，过滤出的溪水实体顺序即 createPixelScene 传入的帧顺序。
  const waterEntities = scene.list().filter((entity) => entity.id.startsWith(WATER_ID_PREFIX));
  if (!Number.isInteger(frameIndex) || frameIndex < 0 || frameIndex >= waterEntities.length) {
    throw new RangeError(`溪水帧序号越界：${frameIndex}（共 ${waterEntities.length} 帧）`);
  }
  waterEntities.forEach((entity, index) => {
    entity.visible = index === frameIndex;
  });
}
