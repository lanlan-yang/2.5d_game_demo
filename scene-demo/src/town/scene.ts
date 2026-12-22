import type { Stage } from "ply2d";
import { createScene, type Scene } from "ply2d/scene";
import { cameraBoundsForMap } from "./camera";
import {
  BACKGROUND_COLOR,
  GROUND_BASE_COLOR,
  GROUND_EDGE_COLOR,
  GROUND_TILE_LINE_COLOR,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAP_HEIGHT,
  MAP_WIDTH,
  TILE_SIZE,
  TOWN_SQUASH,
} from "./constants";

/**
 * 建一个 320×180 的俯视小镇骨架：squash 0.97、相机初始落在地图中央、
 * 相机边界卡住地图四边。此刻场景里还没有任何精灵，只有一层地面占位。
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

/** 合成一帧并上屏用的场景数据：先画地面占位，再留给后续精灵按深度排序绘制。 */
export function renderTown(scene: Scene): void {
  scene.render({
    onBeforeEntities: (stage, originX, originY) => {
      // 地面占位与相机用同一个 squash，纵向网格线才和后续精灵的世界坐标一致。
      drawGroundPlaceholder(stage, originX, originY, scene.camera.squash);
    },
  });
}

/**
 * 画地面占位：整块地图填草地底色，再按 16 像素瓦片画淡网格线、按地图外沿画深色边界。
 * 网格与边界只服务于「肉眼确认相机在平移、边界卡在地图内」，04 票会整块换成烘焙好的地面底图。
 */
export function drawGroundPlaceholder(
  stage: Stage,
  originX: number,
  originY: number,
  squash: number,
): void {
  stage.buf32.fill(GROUND_BASE_COLOR);
  drawTileGrid(stage, originX, originY, squash);
  drawMapEdges(stage, originX, originY, squash);
}

/** 按世界坐标的瓦片边界画网格线；纵向按 squash 换算成行，横向 1:1 换算成列。 */
function drawTileGrid(stage: Stage, originX: number, originY: number, squash: number): void {
  const firstColumn = Math.ceil(-originX / TILE_SIZE);
  const lastColumn = Math.floor((stage.aw - 1 - originX) / TILE_SIZE);
  for (let tile = firstColumn; tile <= lastColumn; tile++) {
    fillColumn(stage, originX + tile * TILE_SIZE, GROUND_TILE_LINE_COLOR);
  }

  const rowStep = TILE_SIZE * squash;
  const firstRow = Math.ceil(-originY / rowStep);
  const lastRow = Math.floor((stage.ah - 1 - originY) / rowStep);
  for (let tile = firstRow; tile <= lastRow; tile++) {
    fillRow(stage, Math.round(originY + tile * rowStep), GROUND_TILE_LINE_COLOR);
  }
}

/**
 * 地图四边各画两像素边界，都向地图内侧收，相机卡到边界时画布最外列/行能看到它。
 * 边界行按 squash 换算后可能正好舍入到画布外一格（相机贴地图底边时），这里收到最后一行，
 * 否则底边会在视觉上少一像素。
 */
function drawMapEdges(stage: Stage, originX: number, originY: number, squash: number): void {
  for (const worldX of [0, 1, MAP_WIDTH - 2, MAP_WIDTH - 1]) {
    fillColumn(stage, snapToLastPixel(Math.round(originX + worldX), stage.aw), GROUND_EDGE_COLOR);
  }
  for (const worldY of [0, 1, MAP_HEIGHT - 2, MAP_HEIGHT - 1]) {
    const row = Math.round(originY + worldY * squash);
    fillRow(stage, snapToLastPixel(row, stage.ah), GROUND_EDGE_COLOR);
  }
}

/** 舍入结果正好落在画布外一格时收回到最后一个可见像素，更远则保持越界（由填充函数丢弃）。 */
function snapToLastPixel(index: number, size: number): number {
  return index === size ? size - 1 : index;
}

/** 把画布的一列填成指定颜色，列号越界时忽略。 */
function fillColumn(stage: Stage, x: number, color: number): void {
  if (x < 0 || x >= stage.aw) return;
  for (let y = 0; y < stage.ah; y++) stage.buf32[y * stage.aw + x] = color;
}

/** 把画布的一行填成指定颜色，行号越界时忽略。 */
function fillRow(stage: Stage, y: number, color: number): void {
  if (y < 0 || y >= stage.ah) return;
  const start = y * stage.aw;
  stage.buf32.fill(color, start, start + stage.aw);
}
