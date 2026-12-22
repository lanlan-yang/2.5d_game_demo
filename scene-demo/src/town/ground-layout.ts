/**
 * 俯视小镇地面底图的排版坐标：溪流、石板主街、石板广场、土路与桥位。
 * 单位都是地图像素（1024×576，瓦片 16），04 票的烘焙脚本按这里的参数作画，08 票排版直接引用。
 *
 * 分区按溪流分成东岸与西岸：溪流从地图北边缘偏东斜穿到南边缘偏西，
 * 东岸北部是石板主街（东西向），东岸南部一条樱花道往东南去鸟居，西岸是枫林小径。
 * 木桥是唯一的过河点：48×16（3×1 格）的桥面横跨溪流，北桥头接东岸石板广场的土路。
 */

/** 地图像素坐标。 */
export interface GroundPoint {
  x: number;
  y: number;
}

/** 一条有宽度的折线：溪流和土路都用它描述。 */
export interface GroundStroke {
  /** 折线的像素宽度（横跨折线方向）。 */
  width: number;
  points: GroundPoint[];
}

/** 轴对齐矩形，`x` / `y` 是左上角。 */
export interface GroundRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 溪流：北边缘 → 南边缘的斜向折线，宽 40 像素（2.5 格，落在 2–3 格的要求内），
 * 两岸各 6 像素岸线。折线整体偏西，把地图切成东岸（镇子与樱花道）和西岸（枫林）。
 */
export const STREAM = {
  width: 40,
  bankWidth: 6,
  points: [
    { x: 624, y: 0 },
    { x: 608, y: 96 },
    { x: 568, y: 240 },
    { x: 528, y: 360 },
    { x: 480, y: 480 },
    { x: 448, y: 576 },
  ],
} satisfies GroundStroke & { bankWidth: number };

/**
 * 石板主街：东岸北部一条东西向的三格宽街道，房子沿街南北两侧排。
 * 西端在溪流东岸留出十几像素草地，街道本身不压到岸线上。
 */
export const MAIN_STREET: GroundRect = { x: 656, y: 64, width: 320, height: 48 };

/** 石板广场：主街西端的岔路口，往南接土路去木桥。 */
export const PLAZA: GroundRect = { x: 656, y: 48, width: 64, height: 144 };

/** 木桥：48×16 的桥面横跨溪流，`x` / `y` 是桥面左上角；08 票按底边中心 `(556, 286)` 摆精灵。 */
export const BRIDGE: GroundRect = { x: 532, y: 270, width: 48, height: 16 };

/** 东岸：广场 → 北桥头的土路，末端伸进桥面范围内，铺桥时不会露缝。 */
export const BRIDGE_APPROACH: GroundStroke = {
  width: 24,
  points: [
    { x: 684, y: 192 },
    { x: 648, y: 222 },
    { x: 566, y: 276 },
  ],
};

/** 西岸：南桥头 → 枫林的小径，起点也在桥面范围内。 */
export const MAPLE_TRAIL: GroundStroke = {
  width: 24,
  points: [
    { x: 552, y: 282 },
    { x: 500, y: 330 },
    { x: 440, y: 392 },
    { x: 376, y: 444 },
  ],
};

/** 东岸：主街 → 东南鸟居方向的樱花道。 */
export const SAKURA_PATH: GroundStroke = {
  width: 24,
  points: [
    { x: 760, y: 100 },
    { x: 792, y: 208 },
    { x: 824, y: 304 },
    { x: 848, y: 400 },
    { x: 832, y: 488 },
  ],
};

/** 全部土路，烘焙时按同一套处理参数依次画。 */
export const DIRT_PATHS: GroundStroke[] = [BRIDGE_APPROACH, MAPLE_TRAIL, SAKURA_PATH];

/** 点到线段的距离。 */
export function distanceToSegment(
  x: number,
  y: number,
  from: GroundPoint,
  to: GroundPoint,
): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(x - from.x, y - from.y);
  const t = Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / lengthSquared));
  return Math.hypot(x - (from.x + dx * t), y - (from.y + dy * t));
}

/** 点到折线的最短距离，用来判断像素落在溪流、岸线还是土路上。 */
export function distanceToPolyline(x: number, y: number, points: GroundPoint[]): number {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const distance = distanceToSegment(x, y, points[i], points[i + 1]);
    if (distance < best) best = distance;
  }
  return best;
}

/** 点到折线的取样结果：距离、沿流向的里程、在折线哪一侧。 */
export interface PolylineSample {
  /** 到折线的最短距离（像素）。 */
  distance: number;
  /** 从折线起点算起的里程（像素），用来给水纹定相位。 */
  along: number;
  /** 点在折线的哪一侧：+1 / -1，用来算出横跨方向的偏移。 */
  side: number;
}

/**
 * 逐点取样折线：取最近线段上的投影，给出距离、里程与所在侧。
 * 水面的波纹要沿流向排相位、沿横跨方向摆动，光有距离不够，所以单独实现一份。
 */
export function samplePolyline(x: number, y: number, points: GroundPoint[]): PolylineSample {
  let distance = Infinity;
  let along = 0;
  let side = 1;
  let travelled = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i];
    const to = points[i + 1];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    const lengthSquared = dx * dx + dy * dy;
    const t =
      lengthSquared === 0
        ? 0
        : Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / lengthSquared));
    const nearestX = from.x + dx * t;
    const nearestY = from.y + dy * t;
    const current = Math.hypot(x - nearestX, y - nearestY);
    if (current < distance) {
      distance = current;
      along = travelled + length * t;
      side = dx * (y - from.y) - dy * (x - from.x) < 0 ? -1 : 1;
    }
    travelled += length;
  }
  return { distance, along, side };
}

/** 折线在某个 y 上的中心 x：只用于校对桥位这种跨溪位置，超出折线范围时返回端点。 */
export function streamCenterXAt(y: number): number {
  const points = STREAM.points;
  if (y <= points[0].y) return points[0].x;
  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i];
    const to = points[i + 1];
    if (y >= from.y && y <= to.y) {
      const t = (y - from.y) / (to.y - from.y);
      return from.x + (to.x - from.x) * t;
    }
  }
  return points[points.length - 1].x;
}

/** 矩形是否包含某个像素中心；用于石板路、广场的逐个像素判定。 */
export function rectContains(rect: GroundRect, x: number, y: number): boolean {
  return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
}
