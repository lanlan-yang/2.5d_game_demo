import { packRgba, type RgbaImage, type TurntableCache } from "ply2d";
import { createTurntableCache } from "ply2d/cache";
import { createScene, type Scene } from "ply2d/scene";

/** 逻辑画布的内部像素宽度。 */
export const LOGICAL_WIDTH = 320;

/** 逻辑画布的内部像素高度。 */
export const LOGICAL_HEIGHT = 180;

/** 显示时相对逻辑画布的整数放大倍数。 */
export const DISPLAY_SCALE = 4;

/** 场景底色：清晨柔和绿意。 */
export const BACKGROUND_COLOR = packRgba(206, 230, 196);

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

/**
 * 把处理后的 2D 像素精灵包成 ply2d 转台缓存：烘焙一次、不描边，
 * 锚点取精灵底边中心，让精灵像素按 1:1 逻辑像素落到 320×180 网格上。
 */
export function createSpriteCache(sprite: RgbaImage): TurntableCache {
  const anchorX = sprite.width >> 1;
  const anchorY = sprite.height - 1;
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

/**
 * 创建 320×180 的 ply2d 场景，放入处理后的像素树精灵，并按顺序放入溪水各帧精灵（默认只显示第一帧）。
 * 调用方通过 `scene.render()` 触发场景合成，把结果写进 `scene.stage`；
 * 溪水帧切换用 `setWaterFrame`。
 */
export function createPixelScene(treeSprite: RgbaImage, waterFrames: RgbaImage[] = []): Scene {
  const scene = createScene(LOGICAL_WIDTH, LOGICAL_HEIGHT, { background: BACKGROUND_COLOR });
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
  const waterEntities = scene
    .list()
    .filter((entity) => entity.id.startsWith(WATER_ID_PREFIX))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (!Number.isInteger(frameIndex) || frameIndex < 0 || frameIndex >= waterEntities.length) {
    throw new RangeError(`溪水帧序号越界：${frameIndex}（共 ${waterEntities.length} 帧）`);
  }
  waterEntities.forEach((entity, index) => {
    entity.visible = index === frameIndex;
  });
}
