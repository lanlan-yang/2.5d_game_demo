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
 * 创建 320×180 的 ply2d 场景，并放入处理后的像素树精灵。
 * 调用方通过 `scene.render()` 触发场景合成，把结果写进 `scene.stage`。
 */
export function createPixelScene(treeSprite: RgbaImage): Scene {
  const scene = createScene(LOGICAL_WIDTH, LOGICAL_HEIGHT, { background: BACKGROUND_COLOR });
  scene.add({
    id: "tree-01",
    cache: createSpriteCache(treeSprite),
    x: TREE_X,
    y: TREE_Y,
    z: 0,
    shadow: false,
  });
  return scene;
}
