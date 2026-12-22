import { packRgba, type FlexibleProp, type RgbaImage, type TurntableCache } from "ply2d";
import { createTurntableCache } from "ply2d/cache";
import { stepFlexibleProps } from "ply2d/rig";
import { createScene, type Scene, type SceneEntity } from "ply2d/scene";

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

/** 鼠标移到画面边缘时，各层在逻辑画布上允许的横向最大视差像素；越靠前的层移动越多，远景不动。 */
const PARALLAX_DEPTH_PX = {
  backdrop: 0,
  water: 1,
  plant: 2,
  stone: 3,
} as const;

/** 竖向视差更克制：只有近景植被和石头最多竖移 1 像素，背景和溪水不动，避免画面上下露边。 */
const PARALLAX_VERTICAL_PX = {
  backdrop: 0,
  water: 0,
  plant: 1,
  stone: 1,
} as const;

/** 参与轻动效的层名。 */
type MotionLayer = keyof typeof PARALLAX_DEPTH_PX;

/** 植物微摆的微风角速度（弧度/秒），慢到看不出规律。 */
const SWAY_WIND_SPEED = 0.9;

/**
 * 每株植物的横向摆动参数。真正算位移的是 ply2d/rig 的 `stepFlexibleProps`（ply2d 的柔性道具摆动求解器）：
 * `windAmplitude` 是微风的横向推力上限，`freq` / `zeta` 控制回摆快慢与阻尼，`phase` 让每株错开节奏。
 */
interface PlantSwayConfig {
  /** 微风横向推力幅值（经求解器换算成约 1–2 像素的摆幅） */
  windAmplitude: number;
  phase: number;
  freq: number;
  zeta: number;
}

/** 花草丛微摆：幅度略大、节奏轻快。 */
const CLUMP_SWAY: Omit<PlantSwayConfig, "phase"> = { windAmplitude: 1.8, freq: 1.9, zeta: 0.45 };

/** 灌木微摆：比花草稳一些。 */
const BUSH_SWAY: Omit<PlantSwayConfig, "phase"> = { windAmplitude: 1.5, freq: 1.8, zeta: 0.5 };

/** 大树微摆：幅度更小、回摆更慢，像树冠被风轻轻带了一下。 */
const TREE_SWAY: Omit<PlantSwayConfig, "phase"> = { windAmplitude: 1.1, freq: 1.3, zeta: 0.55 };

/** 一株植物微摆的运行时状态：配置 + ply2d 柔性道具对象（`bx` 是求解器算出的横向偏移）。 */
interface PlantSway {
  config: PlantSwayConfig;
  prop: FlexibleProp;
}

/** 一个实体参与轻动效所需的基准位置、所在层与可选的植物摆动状态。 */
interface MotionEntry {
  entity: SceneEntity;
  baseX: number;
  baseY: number;
  layer: MotionLayer;
  sway?: PlantSway;
}

/** 单个场景的轻动效状态：实体基准摆位 + 当前归一化鼠标位置。 */
interface MotionState {
  entries: MotionEntry[];
  pointerX: number;
  pointerY: number;
}

/** 场景实例到轻动效状态的映射，挂在 WeakMap 上，不改动 ply2d 的 Scene 类型。 */
const motionStates = new WeakMap<Scene, MotionState>();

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

/** 添加一层左上角对齐屏幕坐标的背景精灵，返回实体供轻动效登记基准位置。 */
function addBackdrop(scene: Scene, id: string, sprite: RgbaImage, screenX: number, screenY: number): SceneEntity {
  const { x, y } = screenToWorld(screenX, screenY);
  return scene.add({
    id,
    cache: createSpriteCache(sprite, { anchorX: 0, anchorY: 0 }),
    x,
    y,
    z: 0,
    shadow: false,
  });
}

/** 添加一个底边中心对齐屏幕摆位的普通精灵，返回实体供轻动效登记基准位置。 */
function addSprite(scene: Scene, placement: SpritePlacement, sprite: RgbaImage, visible = true): SceneEntity {
  const { x, y } = screenToWorld(placement.screenX, placement.screenY);
  return scene.add({
    id: placement.id,
    cache: createSpriteCache(sprite),
    x,
    y,
    z: 0,
    shadow: false,
    visible,
  });
}

/** 把实体登记到轻动效状态里；植物额外创建一个 ply2d 柔性道具对象，后面交给 stepFlexibleProps 驱动。 */
function registerMotion(scene: Scene, entity: SceneEntity, layer: MotionLayer, swayConfig?: PlantSwayConfig): void {
  const state = motionStates.get(scene);
  if (!state) return;
  const sway: PlantSway | undefined = swayConfig
    ? {
        config: swayConfig,
        // flex 是 ply2d FlexibleProp 必填字段，当前只用它的横向摆动求解。
        prop: { x: entity.x, y: entity.y, flex: 1, freq: swayConfig.freq, zeta: swayConfig.zeta },
      }
    : undefined;
  state.entries.push({ entity, baseX: entity.x, baseY: entity.y, layer, sway });
}

/** 把当前鼠标视差与植物摆动合成为整数逻辑像素偏移，写回每个实体的位置。 */
function applyMotionOffsets(state: MotionState): void {
  for (const entry of state.entries) {
    const parallaxX = Math.round(-state.pointerX * PARALLAX_DEPTH_PX[entry.layer]);
    const parallaxY = Math.round(-state.pointerY * PARALLAX_VERTICAL_PX[entry.layer]);
    const swayX = entry.sway ? Math.round(entry.sway.prop.bx ?? 0) : 0;
    entry.entity.x = entry.baseX + parallaxX + swayX;
    // 实体 y 是世界坐标，除以 squash 后正好对应整数屏幕像素位移。
    entry.entity.y = entry.baseY + parallaxY / SCENE_SQUASH;
  }
}

/** 把视差输入夹到 -1..1；非有限值当作回中。 */
function clampPointer(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-1, Math.min(1, value));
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
  motionStates.set(scene, { entries: [], pointerX: 0, pointerY: 0 });
  registerMotion(scene, addBackdrop(scene, "sky-01", sprites.sky, 0, 0), "backdrop");
  // 山丘底边行号含端点，所以上边缘 = 底边 - 高度 + 1；底边以下的部分会被草地遮住。
  registerMotion(
    scene,
    addBackdrop(scene, "hills-01", sprites.hills, 0, HILLS_BOTTOM_Y - sprites.hills.height + 1),
    "backdrop",
  );
  registerMotion(
    scene,
    addBackdrop(scene, "grass-01", sprites.grass, 0, LOGICAL_HEIGHT - sprites.grass.height),
    "backdrop",
  );
  sprites.waterFrames.forEach((frame, index) => {
    const entity = addSprite(
      scene,
      {
        id: `${WATER_ID_PREFIX}${String(index + 1).padStart(2, "0")}`,
        screenX: WATER_PLACEMENT.screenX,
        screenY: WATER_PLACEMENT.screenY,
      },
      frame,
      index === 0,
    );
    registerMotion(scene, entity, "water");
  });
  sprites.clumps.forEach((sprite, index) => {
    const entity = addSprite(scene, CLUMP_PLACEMENTS[index], sprite);
    registerMotion(scene, entity, "plant", { ...CLUMP_SWAY, phase: index * 2.1 });
  });
  registerMotion(scene, addSprite(scene, BUSH_PLACEMENT, sprites.bush), "plant", { ...BUSH_SWAY, phase: 0.9 });
  sprites.trees.forEach((sprite, index) => {
    const entity = addSprite(scene, TREE_PLACEMENTS[index], sprite);
    registerMotion(scene, entity, "plant", { ...TREE_SWAY, phase: 1.2 + index * 2.3 });
  });
  sprites.stones.forEach((sprite, index) => {
    const entity = addSprite(scene, STONE_PLACEMENTS[index], sprite);
    registerMotion(scene, entity, "stone");
  });
  return scene;
}

/**
 * 按当前时间步进植物微摆：用 ply2d/rig 的 `stepFlexibleProps` 把随时间缓慢反向的微风推力
 * 换算成每株花草、树的横向偏移，再写回实体位置。精灵缓存只在建场景时烘焙一次，这里只改摆位、
 * 不逐帧重绘素材。`time` 为已播放秒数，`dt` 为距上一帧的秒数。
 */
export function stepPlantSway(scene: Scene, time: number, dt: number): void {
  const state = motionStates.get(scene);
  if (!state) return;
  for (const entry of state.entries) {
    const sway = entry.sway;
    if (!sway) continue;
    const { windAmplitude, phase } = sway.config;
    // 风本身按正弦在正负之间缓慢变化，植物才会左右来回摆而不是一直歪向一边。
    const windX = windAmplitude * Math.sin(time * SWAY_WIND_SPEED + phase);
    stepFlexibleProps([sway.prop], { t: time, dt, wind: [windX, 0] });
  }
  applyMotionOffsets(state);
}

/**
 * 设置鼠标视差：`pointerX` / `pointerY` 是鼠标相对画面中心的归一化位置（-1..1，超界夹回）。
 * 溪水最多横向移动 1 像素、花草树 2 像素、前景石头 3 像素，天空/山丘/草地保持不动，形成前后层次。
 */
export function applyPointerParallax(scene: Scene, pointerX: number, pointerY: number): void {
  const state = motionStates.get(scene);
  if (!state) return;
  state.pointerX = clampPointer(pointerX);
  state.pointerY = clampPointer(pointerY);
  applyMotionOffsets(state);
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
