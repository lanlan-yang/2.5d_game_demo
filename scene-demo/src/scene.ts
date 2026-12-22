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

/** 场景底色：清晨柔和绿意；环境背景层铺满后只作为兜底。 */
export const BACKGROUND_COLOR = packRgba(206, 230, 196);

/** 远景山丘底边（含该行）在逻辑画布上的屏幕纵坐标；下半部分会被草地遮住，形成前后层次。 */
export const HILLS_BOTTOM_Y = 90;

/** 溪水两帧交替的间隔毫秒数，约 3 fps。 */
export const WATER_FRAME_INTERVAL_MS = 333;

/** 溪水帧实体 id 前缀。 */
const WATER_ID_PREFIX = "water-";

/** 场景中使用的全部精灵素材；trees/clumps/stones 依次对应 tree-01..03、clump-01..03、stone-01..02。 */
export interface SceneSprites {
  sky: RgbaImage;
  hills: RgbaImage;
  grass: RgbaImage;
  trees: [RgbaImage, RgbaImage, RgbaImage];
  bush: RgbaImage;
  clumps: [RgbaImage, RgbaImage, RgbaImage];
  stones: [RgbaImage, RgbaImage];
  waterFrames: RgbaImage[];
}

/** 精灵缓存锚点，默认取底边中心；背景层需要左上角锚点。 */
export interface SpriteAnchor {
  anchorX: number;
  anchorY: number;
}

/** 普通精灵在逻辑画布上的固定摆位：screenX 为底边中心横坐标，screenY 为底边行号（含）。 */
interface SpritePlacement {
  id: string;
  screenX: number;
  screenY: number;
}

/** 溪水底边中心摆位：靠右，落在画面中下部，给前景花草、树和石头留出空间。 */
const WATER_PLACEMENT = { screenX: 220, screenY: 136 };

/** 花草丛摆位：在溪水之后、树之前。 */
const CLUMP_PLACEMENTS: SpritePlacement[] = [
  { id: "clump-01", screenX: 48, screenY: 142 },
  { id: "clump-02", screenX: 190, screenY: 144 },
  { id: "clump-03", screenX: 222, screenY: 140 },
];

/** 灌木摆位：溪水之后、树之前。 */
const BUSH_PLACEMENT: SpritePlacement = { id: "bush-01", screenX: 166, screenY: 147 };

/** 三棵大树摆位：在花草丛与灌木之后，覆盖溪水前景。 */
const TREE_PLACEMENTS: SpritePlacement[] = [
  { id: "tree-01", screenX: 104, screenY: 148 },
  { id: "tree-02", screenX: 268, screenY: 166 },
  { id: "tree-03", screenX: 306, screenY: 168 },
];

/** 前景石头摆位：在所有植被之后，位于画面最前。 */
const STONE_PLACEMENTS: SpritePlacement[] = [
  { id: "stone-01", screenX: 56, screenY: 174 },
  { id: "stone-02", screenX: 214, screenY: 178 },
];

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

/** 把逻辑画布上的屏幕坐标换算成 ply2d 世界坐标；背景层用左上角锚点，普通精灵用底边中心锚点。 */
function screenToWorld(screenX: number, screenY: number): { x: number; y: number } {
  return {
    x: screenX - LOGICAL_WIDTH / 2,
    y: (screenY - LOGICAL_HEIGHT / 2) / SCENE_SQUASH,
  };
}

/** 添加一层左上角对齐屏幕坐标的背景精灵。 */
function addBackdrop(scene: Scene, id: string, sprite: RgbaImage, screenX: number, screenY: number): void {
  const { x, y } = screenToWorld(screenX, screenY);
  scene.add({
    id,
    cache: createSpriteCache(sprite, { anchorX: 0, anchorY: 0 }),
    x,
    y,
    z: 0,
    shadow: false,
  });
}

/** 添加一个底边中心对齐屏幕摆位的普通精灵。 */
function addSprite(scene: Scene, placement: SpritePlacement, sprite: RgbaImage, visible = true): void {
  const { x, y } = screenToWorld(placement.screenX, placement.screenY);
  scene.add({
    id: placement.id,
    cache: createSpriteCache(sprite),
    x,
    y,
    z: 0,
    shadow: false,
    visible,
  });
}

/**
 * 创建 320×180 的 ply2d 场景，按天空 → 远景山丘 → 草地 → 溪水 → 花草 → 灌木 → 树 → 前景石头的
 * 层次放入精灵（溪水默认只显示第一帧）。调用方通过 `scene.render()` 触发场景合成，把结果写进
 * `scene.stage`；溪水帧切换用 `setWaterFrame`。
 */
export function createPixelScene(sprites: SceneSprites): Scene {
  const scene = createScene(LOGICAL_WIDTH, LOGICAL_HEIGHT, {
    background: BACKGROUND_COLOR,
    squash: SCENE_SQUASH,
  });
  addBackdrop(scene, "sky-01", sprites.sky, 0, 0);
  // 山丘底边行号含端点，所以上边缘 = 底边 - 高度 + 1；底边以下的部分会被草地遮住。
  addBackdrop(scene, "hills-01", sprites.hills, 0, HILLS_BOTTOM_Y - sprites.hills.height + 1);
  addBackdrop(scene, "grass-01", sprites.grass, 0, LOGICAL_HEIGHT - sprites.grass.height);
  sprites.waterFrames.forEach((frame, index) => {
    addSprite(
      scene,
      {
        id: `${WATER_ID_PREFIX}${String(index + 1).padStart(2, "0")}`,
        screenX: WATER_PLACEMENT.screenX,
        screenY: WATER_PLACEMENT.screenY,
      },
      frame,
      index === 0,
    );
  });
  sprites.clumps.forEach((sprite, index) => addSprite(scene, CLUMP_PLACEMENTS[index], sprite));
  addSprite(scene, BUSH_PLACEMENT, sprites.bush);
  sprites.trees.forEach((sprite, index) => addSprite(scene, TREE_PLACEMENTS[index], sprite));
  sprites.stones.forEach((sprite, index) => addSprite(scene, STONE_PLACEMENTS[index], sprite));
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
