/**
 * 俯视小镇的骨架常量：逻辑画布、地图格数与像素尺寸、投影 squash。
 * 地图比逻辑画布大，逻辑画布在这里是相机的取景框；瓦片 16 像素，地图 64×36 格 = 1024×576。
 */
import { packRgba } from "ply2d";

export const LOGICAL_WIDTH = 320;
export const LOGICAL_HEIGHT = 180;
export const TILE_SIZE = 16;
export const MAP_TILES_X = 64;
export const MAP_TILES_Y = 36;
export const MAP_WIDTH = MAP_TILES_X * TILE_SIZE;
export const MAP_HEIGHT = MAP_TILES_Y * TILE_SIZE;

/**
 * 星露谷式正俯视的 squash。不取 1.0：ply2d 的俯角由 asin(squash) 换算，
 * 满 1.0 会让 camera.depthOf 退化成只比较 z，同排物体的前后顺序随机，遮挡会闪。
 */
export const SCENE_SQUASH = 0.97;

/** WASD 平移速度，按逻辑画布（屏幕）像素/秒计，斜向也保持这个速度。 */
export const PAN_SPEED_PX_PER_SEC = 90;

/** 平移起停的阻尼时间常数（秒）：按下后速度按指数逼近满速，松手后按同一节奏停下。 */
export const PAN_DAMPING_SECONDS = 0.12;

/**
 * 地面占位的三个颜色：草地底色、每格一条的瓦片网格线、地图四边的边界线。
 * 网格线与边界线只用来在没有任何素材时肉眼确认相机确实在平移，04 票会换成烘焙好的地面底图。
 */
export const GROUND_BASE_COLOR = packRgba(124, 158, 86);
export const GROUND_TILE_LINE_COLOR = packRgba(112, 146, 78);
export const GROUND_EDGE_COLOR = packRgba(70, 88, 54);

/** 场景兜底底色：相机边界正确时不该出现在画面上。 */
export const BACKGROUND_COLOR = packRgba(44, 52, 38);

/** 显示时相对逻辑画布的整数放大倍数上限。 */
export const DISPLAY_SCALE = 4;
