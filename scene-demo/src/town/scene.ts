import type { RgbaImage, Stage } from "ply2d";
import { packRgba } from "ply2d";
import { createScene, type Scene } from "ply2d/scene";
import { cameraBoundsForMap } from "./camera";
import {
  BACKGROUND_COLOR,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAP_HEIGHT,
  MAP_WIDTH,
  TOWN_SQUASH,
} from "./constants";

/** 地面底图还没加载出来时的兜底草地色，只在加载失败的那一帧之后用。 */
export const GROUND_FALLBACK_COLOR = packRgba(124, 158, 86);

/**
 * 建一个 320×180 的俯视小镇骨架：squash 0.97、相机初始落在地图中央、
 * 相机边界卡住地图四边。地面底图由 04 票的烘焙脚本产出，这里只负责按相机位置裁一块画上去。
 */
export function createTownScene(): Scene {
  const scene = createScene(LOGICAL_WIDTH, LOGICAL_HEIGHT, {
    background: BACKGROUND_COLOR,
    squash: TOWN_SQUASH,
  });
  scene.camera.bounds = cameraBoundsForMap();
  scene.camera.snap(MAP_WIDTH / 2, MAP_HEIGHT / 2);
  return scene;
}

/** 合成一帧：先铺地面底图，再留给后续精灵按深度排序绘制。 */
export function renderTown(scene: Scene, ground?: RgbaImage): void {
  scene.render({
    onBeforeEntities: (stage, originX, originY) => {
      if (ground) drawGround(stage, ground, originX, originY, scene.camera.squash);
      else stage.buf32.fill(GROUND_FALLBACK_COLOR);
    },
  });
}

/**
 * 把 1024×576 的地面底图按相机原点裁一块画到 320×180 画布上。
 * 横向世界坐标 1:1 映射到屏幕，纵向按 squash 压缩，和精灵的世界坐标保持同一套换算；
 * 越界的行列留空，相机边界正确时不会发生。
 */
export function drawGround(
  stage: Stage,
  ground: RgbaImage,
  originX: number,
  originY: number,
  squash: number,
): void {
  for (let screenY = 0; screenY < stage.ah; screenY++) {
    const worldY = Math.floor((screenY - originY) / squash);
    if (worldY < 0 || worldY >= ground.height) continue;
    const sourceRow = worldY * ground.width;
    const targetRow = screenY * stage.aw;
    for (let screenX = 0; screenX < stage.aw; screenX++) {
      const worldX = screenX - originX;
      if (worldX < 0 || worldX >= ground.width) continue;
      const source = (sourceRow + worldX) * 4;
      stage.buf32[targetRow + screenX] =
        (255 << 24) |
        (ground.data[source + 2] << 16) |
        (ground.data[source + 1] << 8) |
        ground.data[source];
    }
  }
}
