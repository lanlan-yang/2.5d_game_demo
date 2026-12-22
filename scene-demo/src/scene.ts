import {
  applyOutlines,
  createStage,
  drawVolumeInverse,
  makeLight,
  packRgba,
  type FlexibleProp,
  type Mat3,
  type RgbaImage,
  type Stage,
  type TurntableCache,
  type Volume,
} from "ply2d";
import { createTurntableCache } from "ply2d/cache";
import { carveFourViews, type FourViews } from "ply2d/importers/carve";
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

/** 溪水每一帧的横向镜像副本 id 后缀：把溪流左端接到画布外，藏掉素材被裁直的端头。 */
const WATER_MIRROR_SUFFIX = "b";

/** 植物微摆的微风角速度（弧度/秒），慢到看不出规律。 */
const SWAY_WIND_SPEED = 0.9;

/**
 * 每株植物预烘焙的弯曲帧数（奇数）：0 号帧是竖直姿态，其余帧把顶部弯曲量从 0 均匀铺到 ±maxBendPx。
 * 每帧只在首次用到时由精灵画一次，之后靠切换实体 yaw 选帧，不逐帧重绘素材。
 */
const SWAY_FRAME_COUNT = 17;

/** 相邻弯曲帧对应的 yaw 弧度间隔。 */
const SWAY_FRAME_STEP_RAD = (Math.PI * 2) / SWAY_FRAME_COUNT;

/** 从 0 弯曲到最大弯曲之间的档位数。 */
const SWAY_HALF_SPAN = (SWAY_FRAME_COUNT - 1) / 2;

/**
 * 每株植物的微摆参数。ply2d/rig 的 `stepFlexibleProps`（ply2d 的柔性道具摆动求解器）负责算横向弯曲量：
 * `windAmplitude` 是微风推力上限，`freq` / `zeta` 控制回摆快慢与阻尼，`phase` 让每株错开节奏；
 * `maxBendPx` 是预烘焙帧里顶部最大弯曲像素，`swayPow` 让根部保持不动、越往上弯曲越大（树用更高幂次稳住树干）。
 */
interface PlantSwayConfig {
  /** 微风横向推力幅值（经求解器换算成弯曲量） */
  windAmplitude: number;
  phase: number;
  freq: number;
  zeta: number;
  /** 预烘焙弯曲帧的顶部最大横向偏移像素 */
  maxBendPx: number;
  /** 弯曲随高度增长的幂次：越大则越靠近顶部才摆 */
  swayPow: number;
}

/** 花草丛微摆：从根部往上整簇轻弯，顶部最多 2 像素。 */
const CLUMP_SWAY: Omit<PlantSwayConfig, "phase"> = {
  windAmplitude: 1.8,
  freq: 1.9,
  zeta: 0.45,
  maxBendPx: 2,
  swayPow: 1.8,
};

/** 灌木微摆：比花草稳一些，顶部最多 2 像素。 */
const BUSH_SWAY: Omit<PlantSwayConfig, "phase"> = {
  windAmplitude: 1.5,
  freq: 1.8,
  zeta: 0.5,
  maxBendPx: 2,
  swayPow: 1.8,
};

/** 大树微摆：树干基本不动，只有树冠轻晃约 2 像素。 */
const TREE_SWAY: Omit<PlantSwayConfig, "phase"> = {
  windAmplitude: 1.1,
  freq: 1.3,
  zeta: 0.55,
  maxBendPx: 2,
  swayPow: 2.4,
};

/** 一株植物微摆的运行时状态：配置 + ply2d 柔性道具对象（`bx` 是求解器算出的横向偏移）。 */
interface PlantSway {
  entity: SceneEntity;
  config: PlantSwayConfig;
  prop: FlexibleProp;
}

/** 场景实例到它名下全部微摆植物的映射，挂在 WeakMap 上，不改动 ply2d 的 Scene 类型。 */
const plantSways = new WeakMap<Scene, PlantSway[]>();

/** 场景中使用的全部精灵素材；trees/clumps/stones 依次对应 tree-01..03、clump-01..03、stone-01..02。 */
export interface SceneSprites {
  sky: RgbaImage;
  hills: RgbaImage;
  grass: RgbaImage;
  trees: [RgbaImage, RgbaImage, RgbaImage];
  bush: RgbaImage;
  clumps: [RgbaImage, RgbaImage, RgbaImage];
  stones: [RgbaImage, RgbaImage];
  /** 石头堆叠实验的顶/侧/前/后四视图；提供时用它替换第二块单层石头，不提供则保留原有单层石头。 */
  stoneStack?: FourViews;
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

/**
 * 溪水底边中心摆位：右端伸出画布外，让素材被裁直的右端头不出现在画面里；
 * 左端再用一份横向镜像副本接上（镜像副本右边缘正好贴住这里的左边缘），于是溪流两端都在画布外。
 */
const WATER_PLACEMENT = { screenX: 240, screenY: 136 };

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

/** 石头堆叠实验替换 stone-02 时使用的实体 id，便于在场景里单独识别。 */
const STONE_STACK_ID = "stone-02-stack";

/** 把一张像素精灵画到 stage 的 (left, top) 处；`bendPx` 非零时按行错切，底边固定、越往上偏移越大。 */
function drawSpritePixels(
  stage: Stage,
  sprite: RgbaImage,
  left: number,
  top: number,
  bendPx = 0,
  swayPow = 1,
): void {
  const lastRow = Math.max(1, sprite.height - 1);
  for (let y = 0; y < sprite.height; y++) {
    const heightFactor = sprite.height === 1 ? 0 : (sprite.height - 1 - y) / lastRow;
    const rowOffset = bendPx === 0 ? 0 : Math.round(bendPx * Math.pow(heightFactor, swayPow));
    for (let x = 0; x < sprite.width; x++) {
      const i = (y * sprite.width + x) * 4;
      const alpha = sprite.data[i + 3];
      if (alpha === 0) continue;
      const color = packRgba(sprite.data[i], sprite.data[i + 1], sprite.data[i + 2], alpha);
      stage.setPixel(left + x + rowOffset, top + y, color, 0);
    }
  }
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
      drawSpritePixels(stage, sprite, 0, 0);
    },
    { steps: 1, size, anchorX, anchorY, outline: false },
  );
}

/**
 * 为植物创建带预烘焙弯曲帧的转台缓存：锚点仍是精灵底边中心，底部像素固定，顶部按 `swayPow` 放大横向偏移。
 * 缓存按 yaw 量化取帧，弯曲帧只在首次用到时画一次。
 */
function createSwaySpriteCache(sprite: RgbaImage, maxBendPx: number, swayPow: number): TurntableCache {
  const pad = Math.ceil(maxBendPx) + 1;
  const anchorX = (sprite.width >> 1) + pad;
  const anchorY = sprite.height - 1;
  const size = Math.max(sprite.width + pad * 2, sprite.height);
  return createTurntableCache(
    (stage, angleRad) => {
      const index = Math.round(angleRad / SWAY_FRAME_STEP_RAD) % SWAY_FRAME_COUNT;
      drawSpritePixels(stage, sprite, pad, 0, swayFrameBend(index, maxBendPx), swayPow);
    },
    { steps: SWAY_FRAME_COUNT, size, anchorX, anchorY, outline: false },
  );
}

/** 把弯曲帧序号换算成顶部弯曲像素：0 号帧竖直，正负两侧对称分布。 */
function swayFrameBend(index: number, maxBendPx: number): number {
  if (index === 0) return 0;
  const level = index <= SWAY_HALF_SPAN ? index : SWAY_FRAME_COUNT - index;
  const sign = index <= SWAY_HALF_SPAN ? 1 : -1;
  return (sign * level * maxBendPx) / SWAY_HALF_SPAN;
}

/** 把求解器算出的弯曲像素量化到最接近的预烘焙帧序号。 */
function swayFrameIndexFor(bendPx: number, maxBendPx: number): number {
  const clamped = Math.max(-maxBendPx, Math.min(maxBendPx, bendPx));
  const level = Math.round((Math.abs(clamped) / maxBendPx) * SWAY_HALF_SPAN);
  if (level === 0) return 0;
  return clamped > 0 ? level : SWAY_FRAME_COUNT - level;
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
function addSprite(
  scene: Scene,
  placement: SpritePlacement,
  sprite: RgbaImage,
  visible = true,
  cache = createSpriteCache(sprite),
): SceneEntity {
  const { x, y } = screenToWorld(placement.screenX, placement.screenY);
  return scene.add({
    id: placement.id,
    cache,
    x,
    y,
    z: 0,
    shadow: false,
    visible,
  });
}

/** 添加一株带微摆的植物：精灵先烘焙成带弯曲帧的缓存，再登记到场景的微摆列表。 */
function addPlant(scene: Scene, placement: SpritePlacement, sprite: RgbaImage, config: PlantSwayConfig): void {
  const cache = createSwaySpriteCache(sprite, config.maxBendPx, config.swayPow);
  const entity = addSprite(scene, placement, sprite, true, cache);
  const sways = plantSways.get(scene);
  if (!sways) return;
  sways.push({
    entity,
    config,
    // flex 是 ply2d FlexibleProp 必填字段，当前只用它的横向摆动求解。
    prop: { x: entity.x, y: entity.y, flex: 1, freq: config.freq, zeta: config.zeta },
  });
}

/** 把精灵左右翻转为一张新的 RGBA 图，用于把溪流端头接到画布外。 */
function mirrorSprite(sprite: RgbaImage): RgbaImage {
  const { width, height } = sprite;
  const data = new Uint8ClampedArray(sprite.data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      const to = (y * width + (width - 1 - x)) * 4;
      data[to] = sprite.data[from];
      data[to + 1] = sprite.data[from + 1];
      data[to + 2] = sprite.data[from + 2];
      data[to + 3] = sprite.data[from + 3];
    }
  }
  return { width, height, data };
}

/** 从溪水实体 id 解析所属帧序号：`water-01` 与 `water-01b` 都属于第 0 帧。 */
function waterFrameIndexOf(id: string): number {
  return Number(id.slice(WATER_ID_PREFIX.length, WATER_ID_PREFIX.length + 2)) - 1;
}

/**
 * 把雕刻出的体素石头按场景 squash 投影烘焙成一张普通像素精灵：前下边缘对齐图片底边中心，
 * 描一圈深色轮廓，透明背景。之后每帧只按普通精灵绘制，不重复计算体素。
 */
export function bakeCarvedStoneSprite(volume: Volume): RgbaImage {
  const squash = SCENE_SQUASH;
  const depthOffset = Math.ceil((volume.l - 1) * squash);
  const width = volume.w + 2;
  const height = depthOffset + volume.h + 1;
  const originX = width >> 1;
  const originY = height - 1;
  // 锚点取体素前下边缘中心：世界坐标里的 x/y 直接对应屏幕上的底边中心。
  volume.pivot = [(volume.w - 1) / 2, volume.l - 1, 0];
  const stage = createStage(width, height);
  const identity: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  drawVolumeInverse(
    stage,
    volume,
    { M: identity, bx: -volume.pivot[0], by: -volume.pivot[1], bz: -volume.pivot[2], partId: 1 },
    { originX, originY, squash, lift: 1, light: makeLight([-0.52, -0.40, 0.75], squash) },
  );
  applyOutlines(stage);
  const bytes = new Uint8Array(stage.buf32.buffer, stage.buf32.byteOffset, stage.buf32.byteLength);
  return { width, height, data: new Uint8ClampedArray(bytes) };
}

/** 把石头四视图雕刻成体素，再烘焙成可当作普通精灵摆放的立体石头；round + bevel 让轮廓更像圆润的石头。 */
export function carveStoneSprite(views: FourViews): RgbaImage {
  const volume = carveFourViews(views, { name: STONE_STACK_ID, round: true, bevel: 1, shade: 0.2 });
  return bakeCarvedStoneSprite(volume);
}

/**
 * 创建 320×180 的 ply2d 场景，按天空 → 远景山丘 → 草地 → 溪水 → 花草 → 灌木 → 树 → 前景石头的
 * 层次放入精灵（溪水默认只显示第一帧）。调用方通过 `scene.render()` 触发场景合成，把结果写进
 * `scene.stage`；溪水帧切换用 `setWaterFrame`。
 * 传入 `stoneStack` 时，第二块石头换成四视图雕刻出的立体精灵；不传则保留原有单层石头。
 */
export function createPixelScene(sprites: SceneSprites): Scene {
  const scene = createScene(LOGICAL_WIDTH, LOGICAL_HEIGHT, {
    background: BACKGROUND_COLOR,
    squash: SCENE_SQUASH,
  });
  plantSways.set(scene, []);
  addBackdrop(scene, "sky-01", sprites.sky, 0, 0);
  // 山丘底边行号含端点，所以上边缘 = 底边 - 高度 + 1；底边以下的部分会被草地遮住。
  addBackdrop(scene, "hills-01", sprites.hills, 0, HILLS_BOTTOM_Y - sprites.hills.height + 1);
  addBackdrop(scene, "grass-01", sprites.grass, 0, LOGICAL_HEIGHT - sprites.grass.height);
  sprites.waterFrames.forEach((frame, index) => {
    const suffix = String(index + 1).padStart(2, "0");
    const visible = index === 0;
    addSprite(scene, { id: `${WATER_ID_PREFIX}${suffix}`, ...WATER_PLACEMENT }, frame, visible);
    // 镜像副本的右边缘正好贴住原帧左边缘，把溪流延续到画布左外侧。
    addSprite(
      scene,
      {
        id: `${WATER_ID_PREFIX}${suffix}${WATER_MIRROR_SUFFIX}`,
        screenX: WATER_PLACEMENT.screenX - frame.width,
        screenY: WATER_PLACEMENT.screenY,
      },
      mirrorSprite(frame),
      visible,
    );
  });
  sprites.clumps.forEach((sprite, index) => {
    addPlant(scene, CLUMP_PLACEMENTS[index], sprite, { ...CLUMP_SWAY, phase: index * 2.1 });
  });
  addPlant(scene, BUSH_PLACEMENT, sprites.bush, { ...BUSH_SWAY, phase: 0.9 });
  sprites.trees.forEach((sprite, index) => {
    addPlant(scene, TREE_PLACEMENTS[index], sprite, { ...TREE_SWAY, phase: 1.2 + index * 2.3 });
  });
  sprites.stones.forEach((sprite, index) => {
    if (index === 1 && sprites.stoneStack) {
      addSprite(scene, { ...STONE_PLACEMENTS[index], id: STONE_STACK_ID }, carveStoneSprite(sprites.stoneStack));
      return;
    }
    addSprite(scene, STONE_PLACEMENTS[index], sprite);
  });
  return scene;
}

/**
 * 按当前时间步进植物微摆：用 ply2d/rig 的 `stepFlexibleProps` 把随时间缓慢反向的微风推力
 * 换算成每株花草、树的横向弯曲量，再选取最接近的预烘焙弯曲帧（通过实体 yaw）。
 * 根部像素固定、越往上偏移越大；精灵只在首次用到某一弯曲帧时烘焙一次，这里不逐帧重绘素材。
 * `time` 为已播放秒数，`dt` 为距上一帧的秒数。
 */
export function stepPlantSway(scene: Scene, time: number, dt: number): void {
  const sways = plantSways.get(scene);
  if (!sways) return;
  for (const sway of sways) {
    const { windAmplitude, phase, maxBendPx } = sway.config;
    // 风本身按正弦在正负之间缓慢变化，植物才会左右来回摆而不是一直歪向一边。
    const windX = windAmplitude * Math.sin(time * SWAY_WIND_SPEED + phase);
    stepFlexibleProps([sway.prop], { t: time, dt, wind: [windX, 0] });
    const frameIndex = swayFrameIndexFor(sway.prop.bx ?? 0, maxBendPx);
    sway.entity.yaw = frameIndex * SWAY_FRAME_STEP_RAD;
  }
}

/**
 * 切换到指定序号的溪水帧：只让该帧的溪水实体及其镜像副本可见，其余帧隐藏。
 * 需要先用 `createPixelScene` 传入溪水帧；序号越界时抛 RangeError。
 */
export function setWaterFrame(scene: Scene, frameIndex: number): void {
  const waterEntities = scene.list().filter((entity) => entity.id.startsWith(WATER_ID_PREFIX));
  const frameCount = waterEntities.filter(
    (entity) => !entity.id.endsWith(WATER_MIRROR_SUFFIX),
  ).length;
  if (!Number.isInteger(frameIndex) || frameIndex < 0 || frameIndex >= frameCount) {
    throw new RangeError(`溪水帧序号越界：${frameIndex}（共 ${frameCount} 帧）`);
  }
  for (const entity of waterEntities) {
    entity.visible = waterFrameIndexOf(entity.id) === frameIndex;
  }
}
