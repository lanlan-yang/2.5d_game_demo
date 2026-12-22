import { describe, expect, it } from "vitest";
import { createCamera, type Camera2D } from "ply2d/scene";
import {
  NO_PAN_INPUT,
  cameraBoundsForMap,
  screenToWorld,
  stepCameraPan,
  worldToScreen,
  type TownPanInput,
} from "../src/town/camera";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAP_HEIGHT,
  MAP_WIDTH,
  PAN_SPEED_PX_PER_SEC,
  SCENE_SQUASH,
} from "../src/town/constants";

/** 一帧 60 fps 的秒数，平移测试统一按这个步长推进。 */
const FRAME_SECONDS = 1 / 60;

/** 造一台落在指定世界坐标、没有边界的相机，避免边界干扰换算断言。 */
function cameraAt(x: number, y: number): Camera2D {
  const camera = createCamera({ squash: SCENE_SQUASH });
  camera.x = x;
  camera.y = y;
  return camera;
}

/** 只按下指定方向的平移输入。 */
function panInput(directions: Partial<TownPanInput>): TownPanInput {
  return { ...NO_PAN_INPUT, ...directions };
}

/** 把一个固定世界点投影到画布上，用来观察相机平移带来的屏幕位移。 */
function probeOnCanvas(camera: Camera2D, probeX = 500, probeY = 300): { x: number; y: number } {
  return worldToScreen(camera, probeX, probeY);
}

describe("world and screen conversion", () => {
  it("puts the camera centre at the middle of the logical canvas", () => {
    const camera = cameraAt(MAP_WIDTH / 2, MAP_HEIGHT / 2);

    const center = worldToScreen(camera, MAP_WIDTH / 2, MAP_HEIGHT / 2);
    expect(center.x).toBeCloseTo(LOGICAL_WIDTH / 2, 10);
    expect(center.y).toBeCloseTo(LOGICAL_HEIGHT / 2, 10);
  });

  it("compresses world y by squash when mapping to the canvas", () => {
    const camera = cameraAt(MAP_WIDTH / 2, MAP_HEIGHT / 2);

    // 相机右下方各偏移 100 世界像素：横向 1:1，纵向要乘 squash。
    const point = worldToScreen(camera, MAP_WIDTH / 2 + 100, MAP_HEIGHT / 2 + 100);
    expect(point.x).toBeCloseTo(LOGICAL_WIDTH / 2 + 100, 10);
    expect(point.y).toBeCloseTo(LOGICAL_HEIGHT / 2 + 100 * SCENE_SQUASH, 10);
  });

  it("round-trips arbitrary canvas corners back to world coordinates", () => {
    const camera = cameraAt(410.5, 260.25);

    for (const [sx, sy] of [
      [0, 0],
      [LOGICAL_WIDTH - 1, 0],
      [0, LOGICAL_HEIGHT - 1],
      [LOGICAL_WIDTH - 1, LOGICAL_HEIGHT - 1],
      [123.5, 77.25],
    ]) {
      const world = screenToWorld(camera, sx, sy);
      const screen = worldToScreen(camera, world.x, world.y);
      expect(screen.x, `x 往返 ${sx},${sy}`).toBeCloseTo(sx, 8);
      expect(screen.y, `y 往返 ${sx},${sy}`).toBeCloseTo(sy, 8);
    }
  });

  it("maps the canvas top edge to the world row that squash puts there", () => {
    const camera = cameraAt(MAP_WIDTH / 2, MAP_HEIGHT / 2);

    const top = screenToWorld(camera, LOGICAL_WIDTH / 2, 0);
    expect(top.y).toBeCloseTo(MAP_HEIGHT / 2 - LOGICAL_HEIGHT / 2 / SCENE_SQUASH, 8);
  });
});

describe("camera bounds on the map", () => {
  it("keeps the whole canvas inside the map at both extremes", () => {
    const bounds = cameraBoundsForMap();

    expect(bounds.minX).toBe(LOGICAL_WIDTH / 2);
    expect(bounds.maxX).toBe(MAP_WIDTH - LOGICAL_WIDTH / 2);
    expect(bounds.minY).toBeCloseTo(LOGICAL_HEIGHT / 2 / SCENE_SQUASH, 8);
    expect(bounds.maxY).toBeCloseTo(MAP_HEIGHT - LOGICAL_HEIGHT / 2 / SCENE_SQUASH, 8);

    const camera = createCamera({ squash: SCENE_SQUASH, bounds });
    camera.snap(MAP_WIDTH / 2, MAP_HEIGHT / 2);

    // 卡到左下极端：画布左边缘与下边缘正好贴住地图边界，不会露出地图外。
    camera.snap(bounds.minX, bounds.maxY);
    const bottomLeft = worldToScreen(camera, 0, MAP_HEIGHT);
    expect(bottomLeft.x).toBeCloseTo(0, 8);
    expect(bottomLeft.y).toBeCloseTo(LOGICAL_HEIGHT, 8);

    // 卡到右上极端：画布右边缘与上边缘同样贴住地图边界。
    camera.snap(bounds.maxX, bounds.minY);
    const topRight = worldToScreen(camera, MAP_WIDTH, 0);
    expect(topRight.x).toBeCloseTo(LOGICAL_WIDTH, 8);
    expect(topRight.y).toBeCloseTo(0, 8);
  });

  it("centres the camera when the map is smaller than the canvas", () => {
    const bounds = cameraBoundsForMap(SCENE_SQUASH, LOGICAL_WIDTH, LOGICAL_HEIGHT, 100, 100);

    expect(bounds.minX).toBe(50);
    expect(bounds.maxX).toBe(50);
    expect(bounds.minY).toBe(50);
    expect(bounds.maxY).toBe(50);
  });
});

describe("WASD camera pan", () => {
  it("pans about 90 logical pixels per second once up to speed", () => {
    const camera = cameraAt(MAP_WIDTH / 2, MAP_HEIGHT / 2);
    const input = panInput({ right: true });

    // 先按住 2 秒让阻尼把速度推到稳态，再测接下来 1 秒的屏幕位移。
    for (let frame = 0; frame < 120; frame++) stepCameraPan(camera, input, FRAME_SECONDS);
    const before = probeOnCanvas(camera);
    for (let frame = 0; frame < 60; frame++) stepCameraPan(camera, input, FRAME_SECONDS);
    const after = probeOnCanvas(camera);

    const speed = Math.hypot(after.x - before.x, after.y - before.y);
    expect(speed).toBeGreaterThan(PAN_SPEED_PX_PER_SEC - 1);
    expect(speed).toBeLessThan(PAN_SPEED_PX_PER_SEC + 1);
  });

  it("keeps diagonal speed at the same 90 px/s instead of adding both axes", () => {
    const camera = cameraAt(MAP_WIDTH / 2, MAP_HEIGHT / 2);
    const input = panInput({ right: true, down: true });

    for (let frame = 0; frame < 120; frame++) stepCameraPan(camera, input, FRAME_SECONDS);
    const before = probeOnCanvas(camera);
    for (let frame = 0; frame < 60; frame++) stepCameraPan(camera, input, FRAME_SECONDS);
    const after = probeOnCanvas(camera);

    const speed = Math.hypot(after.x - before.x, after.y - before.y);
    expect(speed).toBeGreaterThan(PAN_SPEED_PX_PER_SEC - 1);
    expect(speed).toBeLessThan(PAN_SPEED_PX_PER_SEC + 1);
    // 两轴各按满速叠加会到约 127 px/s，这里必须明显低于它。
    expect(speed).toBeLessThan(PAN_SPEED_PX_PER_SEC * 1.1);
  });

  it("ramps up on press and glides to a stop after release", () => {
    const camera = cameraAt(MAP_WIDTH / 2, MAP_HEIGHT / 2);
    const startX = camera.x;

    stepCameraPan(camera, panInput({ right: true }), FRAME_SECONDS);
    const firstStep = camera.x - startX;
    // 第一帧只走到满速位移的一小部分，说明起步有阻尼而不是瞬间满速。
    expect(firstStep).toBeGreaterThan(0);
    expect(firstStep).toBeLessThan((PAN_SPEED_PX_PER_SEC * FRAME_SECONDS) / 2);

    for (let frame = 0; frame < 120; frame++) stepCameraPan(camera, panInput({ right: true }), FRAME_SECONDS);
    const releaseX = camera.x;

    stepCameraPan(camera, NO_PAN_INPUT, FRAME_SECONDS);
    // 松手后速度不会立刻归零，还会往前滑一点。
    expect(camera.x).toBeGreaterThan(releaseX);
    expect(camera.vx).toBeLessThan(PAN_SPEED_PX_PER_SEC);

    for (let frame = 0; frame < 120; frame++) stepCameraPan(camera, NO_PAN_INPUT, FRAME_SECONDS);
    const restedX = camera.x;
    stepCameraPan(camera, NO_PAN_INPUT, FRAME_SECONDS);
    expect(Math.abs(camera.x - restedX)).toBeLessThan(0.01);
    expect(Math.abs(camera.vx)).toBeLessThan(0.01);
  });
});

describe("panning inside the map bounds", () => {
  it("never leaves the map and parks exactly on the clamped edge", () => {
    const bounds = cameraBoundsForMap();
    const camera = createCamera({ squash: SCENE_SQUASH, bounds });
    camera.snap(MAP_WIDTH / 2, MAP_HEIGHT / 2);
    const input = panInput({ right: true, up: true });

    for (let frame = 0; frame < 60 * 30; frame++) {
      stepCameraPan(camera, input, FRAME_SECONDS);
      expect(camera.x).toBeLessThanOrEqual(bounds.maxX + 1e-9);
      expect(camera.y).toBeGreaterThanOrEqual(bounds.minY - 1e-9);
    }

    expect(camera.x).toBeCloseTo(bounds.maxX, 6);
    expect(camera.y).toBeCloseTo(bounds.minY, 6);
  });
});
