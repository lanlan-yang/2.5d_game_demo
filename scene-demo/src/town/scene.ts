import type { RgbaImage, Stage } from "ply2d";
import { createScene, type Scene } from "ply2d/scene";
import { createSpriteCache } from "../scene";
import { cameraBoundsForMap } from "./camera";
import {
  BACKGROUND_COLOR,
  GROUND_FALLBACK_COLOR,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  TOWN_SQUASH,
} from "./constants";
import { TOWN_INITIAL_CAMERA, TOWN_PLACEMENTS, type TownAssetId } from "./layout";
import { resolveTownPropSprite, type TownPropImages } from "./props";

/**
 * 建一个 320×180 的俯视小镇骨架：squash 0.97、相机初始落在地图中央的北岸街区、
 * 相机边界卡住地图四边。地面底图由 04 票的烘焙脚本产出，这里只负责按相机位置裁一块画上去。
 */
export function createTownScene(): Scene {
  const scene = createScene(LOGICAL_WIDTH, LOGICAL_HEIGHT, {
    background: BACKGROUND_COLOR,
    squash: TOWN_SQUASH,
  });
  scene.camera.bounds = cameraBoundsForMap();
  scene.camera.snap(TOWN_INITIAL_CAMERA.x, TOWN_INITIAL_CAMERA.y);
  return scene;
}

/**
 * 按 08 票的排版表把 13 件素材摆进场景：每件精灵都按底边中心锚点落地，
 * 遮挡全部交给 createScene 自带的 y 深度排序，不手工分层。
 * 传入的贴图按素材 id 索引，四视图小件由 resolveTownPropSprite 决定用体素烘焙版还是单层版。
 */
export function populateTownLayout(
  scene: Scene,
  sprites: Record<TownAssetId, TownPropImages>,
): void {
  for (const placement of TOWN_PLACEMENTS) {
    const resolved = resolveTownPropSprite(sprites[placement.asset]);
    scene.add({
      id: placement.id,
      cache: createSpriteCache(resolved.image, resolved),
      x: placement.x,
      y: placement.y,
      z: 0,
      shadow: false,
    });
  }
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
