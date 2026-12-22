import { createVolume, packRgba, type Volume } from "ply2d";
import { createScene, type Scene } from "ply2d/scene";

/** 逻辑画布的内部像素宽度。 */
export const LOGICAL_WIDTH = 320;

/** 逻辑画布的内部像素高度。 */
export const LOGICAL_HEIGHT = 180;

/** 显示时相对逻辑画布的整数放大倍数。 */
export const DISPLAY_SCALE = 4;

/** 占位阶段的场景底色：清晨柔和绿意。 */
export const BACKGROUND_COLOR = packRgba(206, 230, 196);

/**
 * 用 ply2d 的体素积木搭一个占位精灵（简化的小树）。
 * 它只负责先占住画面中心，后续会被真实素材树替换，不计入 ADR-0001 的精灵堆叠实验。
 */
export function createPlaceholderSprite(): Volume {
  return createVolume(16, 12, 22, { name: "placeholder-sprite" })
    .fillBox(6, 4, 0, 9, 7, 9, [120, 86, 58])
    .fillSphere(7.5, 5.5, 13.5, 6.5, [70, 150, 88])
    .fillSphere(6, 4.5, 16, 3.4, [112, 190, 118])
    .build({ normals: true });
}

/**
 * 创建 320×180 的 ply2d 场景，并放入唯一的占位精灵。
 * 调用方通过 `scene.render()` 触发场景合成，把结果写进 `scene.stage`。
 */
export function createPixelScene(): Scene {
  const scene = createScene(LOGICAL_WIDTH, LOGICAL_HEIGHT, { background: BACKGROUND_COLOR });
  scene.add({ id: "placeholder", volume: createPlaceholderSprite(), x: 0, y: 0, z: 0 });
  return scene;
}
