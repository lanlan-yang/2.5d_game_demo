import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { packRgba, type RgbaImage } from "ply2d";
import { decodePng } from "ply2d/importers/png";
import { beforeAll, describe, expect, it } from "vitest";
import { createSpriteCache } from "../src/scene";
import { worldToScreen } from "../src/town/camera";
import {
  BACKGROUND_COLOR,
  LOGICAL_WIDTH,
  MAP_HEIGHT,
  MAP_WIDTH,
  TILE_SIZE,
} from "../src/town/constants";
import {
  BRIDGE,
  DIRT_PATHS,
  MAIN_STREET,
  PLAZA,
  SAKURA_PATH,
  STREAM,
  distanceToPolyline,
  rectContains,
} from "../src/town/ground-layout";
import {
  TOWN_ASSET_IDS,
  TOWN_PLACEMENTS,
  footprintsOverlap,
  type TownAssetId,
  type TownZone,
} from "../src/town/layout";
import { resolveTownPropSprite, type TownPropImages } from "../src/town/props";
import { createTownScene, populateTownLayout, renderTown } from "../src/town/scene";

/** 素材库根目录：排版测试直接读库里提交的 13 件精灵与地面底图。 */
const LIBRARY_DIR = fileURLToPath(new URL("../assets/library/", import.meta.url));

/** 分区表里每个素材应出现的次数：13 件素材全部入场。 */
const EXPECTED_ASSET_COUNTS: Record<TownAssetId, number> = {
  "house-01": 1,
  "house-02": 1,
  "torii-01": 1,
  "sakura-01": 7,
  "maple-01": 9,
  "tree-04": 8,
  "bush-02": 8,
  "well-01": 1,
  "lantern-01": 5,
  "bridge-01": 1,
  "fence-01": 6,
  "stone-04": 8,
  "flower-01": 15,
};

/** 分区表里每个分区的实体数。 */
const EXPECTED_ZONE_COUNTS: Record<TownZone, number> = {
  "east-street": 8,
  bridge: 3,
  "east-sakura": 12,
  "west-maple": 9,
  scatter: 39,
};

let ground: RgbaImage;
let sprites: Record<TownAssetId, TownPropImages>;

async function loadPng(id: string, file: string): Promise<RgbaImage> {
  return decodePng(new Uint8Array(await readFile(join(LIBRARY_DIR, id, file))));
}

/** 造一张纯色实心小精灵，用来观察两件同 x 不同 y 时的绘制顺序。 */
function solidSprite(width: number, height: number, color: number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  const r = color & 0xff;
  const g = (color >> 8) & 0xff;
  const b = (color >> 16) & 0xff;
  const a = color >>> 24;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  }
  return { width, height, data };
}

/** 统计一帧里满足颜色条件的像素数。 */
function countPixels(
  pixels: Uint32Array,
  match: (r: number, g: number, b: number) => boolean,
): number {
  let count = 0;
  for (const color of pixels) {
    const r = color & 0xff;
    const g = (color >> 8) & 0xff;
    const b = (color >> 16) & 0xff;
    if (match(r, g, b)) count++;
  }
  return count;
}

beforeAll(async () => {
  ground = await loadPng("ground-01", "ground-0.png");
  const entries = await Promise.all(
    TOWN_ASSET_IDS.map(async (asset) => {
      const sprite = await loadPng(asset, "sprite.png");
      const voxel = asset === "stone-04" ? await loadPng(asset, "voxel.png") : undefined;
      const images: TownPropImages = {
        volumeSource: voxel ? "four-view" : "sprite",
        sprite,
        voxel,
      };
      return [asset, images] as const;
    }),
  );
  sprites = Object.fromEntries(entries) as Record<TownAssetId, TownPropImages>;
}, 60000);

describe("town layout table", () => {
  it("brings all thirteen assets onto the map with the planned zone counts", () => {
    const ids = TOWN_PLACEMENTS.map((placement) => placement.id);
    expect(new Set(ids).size, "实体 id 不能重复").toBe(ids.length);

    const assetCounts = Object.fromEntries(
      TOWN_ASSET_IDS.map((asset) => [asset, 0]),
    ) as Record<TownAssetId, number>;
    const zoneCounts: Record<TownZone, number> = {
      "east-street": 0,
      bridge: 0,
      "east-sakura": 0,
      "west-maple": 0,
      scatter: 0,
    };
    for (const placement of TOWN_PLACEMENTS) {
      assetCounts[placement.asset]++;
      zoneCounts[placement.zone]++;
    }

    expect(assetCounts).toEqual(EXPECTED_ASSET_COUNTS);
    expect(zoneCounts).toEqual(EXPECTED_ZONE_COUNTS);
  });

  it("keeps houses and trees on non-overlapping tile footprints inside the map and off the stream", () => {
    const footprinted = TOWN_PLACEMENTS.filter((placement) => placement.footprint);
    expect(footprinted).toHaveLength(26);
    const streamClearance = STREAM.width / 2 + STREAM.bankWidth;

    for (const placement of footprinted) {
      const footprint = placement.footprint!;
      const left = footprint.col * TILE_SIZE;
      const right = (footprint.col + footprint.cols) * TILE_SIZE;
      const bottom = (footprint.row + footprint.rows) * TILE_SIZE;
      expect(placement.x, `${placement.id} 锚点应取占位底边中心`).toBe((left + right) / 2);
      expect(placement.y, `${placement.id} 锚点应取占位底边`).toBe(bottom);
      expect(footprint.col).toBeGreaterThanOrEqual(0);
      expect(footprint.row).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(MAP_WIDTH);
      expect(bottom).toBeLessThanOrEqual(MAP_HEIGHT);

      // 占位里的每个像素都要离溪流中心线超过「半宽 + 岸线」，不能压进水面或岸线。
      for (let y = footprint.row * TILE_SIZE; y < (footprint.row + footprint.rows) * TILE_SIZE; y++) {
        for (let x = footprint.col * TILE_SIZE; x < (footprint.col + footprint.cols) * TILE_SIZE; x++) {
          const distance = distanceToPolyline(x + 0.5, y + 0.5, STREAM.points);
          if (distance <= streamClearance) {
            throw new Error(`${placement.id} 的占位 (${x},${y}) 压进了溪流或岸线`);
          }
        }
      }
    }

    for (let i = 0; i < footprinted.length; i++) {
      for (let j = i + 1; j < footprinted.length; j++) {
        const a = footprinted[i];
        const b = footprinted[j];
        expect(
          footprintsOverlap(a.footprint!, b.footprint!),
          `${a.id} 与 ${b.id} 的占位叠穿了`,
        ).toBe(false);
      }
    }
  });

  it("anchors the bridge, torii, well and houses to the 04 ground layout", () => {
    const byId = new Map(TOWN_PLACEMENTS.map((placement) => [placement.id, placement]));

    const bridge = byId.get("bridge-01")!;
    expect(bridge.x).toBe(BRIDGE.x + BRIDGE.width / 2);
    expect(bridge.y).toBe(BRIDGE.y + BRIDGE.height);

    const torii = byId.get("torii-01")!;
    const sakuraEnd = SAKURA_PATH.points[SAKURA_PATH.points.length - 1];
    expect(torii.x).toBe(sakuraEnd.x);
    expect(torii.y).toBe(sakuraEnd.y + TILE_SIZE / 2);

    const well = byId.get("well-01")!;
    expect(rectContains(PLAZA, well.x, well.y)).toBe(true);

    // 主屋在街北、木屋在街南，两栋房屋隔着石板主街相对。
    const house01 = byId.get("house-01")!;
    const house02 = byId.get("house-02")!;
    expect(house01.footprint!.row * TILE_SIZE).toBeLessThanOrEqual(MAIN_STREET.y);
    expect(house02.footprint!.row * TILE_SIZE).toBeGreaterThanOrEqual(
      MAIN_STREET.y + MAIN_STREET.height,
    );

    for (const placement of TOWN_PLACEMENTS) {
      expect(placement.x).toBeGreaterThan(0);
      expect(placement.x).toBeLessThan(MAP_WIDTH);
      expect(placement.y).toBeGreaterThan(0);
      expect(placement.y).toBeLessThanOrEqual(MAP_HEIGHT);
    }
  });

  it("keeps every sprite inside the map bounds", () => {
    for (const placement of TOWN_PLACEMENTS) {
      const resolved = resolveTownPropSprite(sprites[placement.asset]);
      const left = placement.x - resolved.anchorX;
      const top = placement.y - resolved.anchorY;
      expect(left, `${placement.id} 左侧出图`).toBeGreaterThanOrEqual(0);
      expect(top, `${placement.id} 顶部出图`).toBeGreaterThanOrEqual(0);
      expect(left + resolved.image.width, `${placement.id} 右侧出图`).toBeLessThanOrEqual(
        MAP_WIDTH,
      );
      expect(top + resolved.image.height, `${placement.id} 底部出图`).toBeLessThanOrEqual(
        MAP_HEIGHT,
      );
    }
  });

  it("keeps sprites off the water, street, plaza and dirt paths except where they belong", () => {
    for (const placement of TOWN_PLACEMENTS) {
      const resolved = resolveTownPropSprite(sprites[placement.asset]);
      const left = placement.x - resolved.anchorX;
      const top = placement.y - resolved.anchorY;
      const { width, height, data } = resolved.image;
      const isBridge = placement.asset === "bridge-01";
      const isTorii = placement.asset === "torii-01";
      const isHouse = placement.id === "house-01";
      const isOnPlaza = placement.id === "well-01" || placement.id === "lantern-03";

      for (let py = 0; py < height; py++) {
        for (let px = 0; px < width; px++) {
          if (data[(py * width + px) * 4 + 3] === 0) continue;
          const wx = left + px;
          const wy = top + py;
          const point = [wx + 0.5, wy + 0.5] as const;

          if (!isBridge && distanceToPolyline(point[0], point[1], STREAM.points) <= STREAM.width / 2) {
            throw new Error(`${placement.id} 压到溪水 (${wx},${wy})`);
          }
          if (!isHouse && rectContains(MAIN_STREET, wx, wy)) {
            throw new Error(`${placement.id} 压到主街 (${wx},${wy})`);
          }
          if (!isOnPlaza && rectContains(PLAZA, wx, wy)) {
            throw new Error(`${placement.id} 压到广场 (${wx},${wy})`);
          }
          if (!isBridge && !isTorii) {
            for (const stroke of DIRT_PATHS) {
              if (distanceToPolyline(point[0], point[1], stroke.points) <= stroke.width / 2) {
                throw new Error(`${placement.id} 压到土路 (${wx},${wy})`);
              }
            }
          }
        }
      }
    }
  });
});

describe("town layout in the scene", () => {
  it("adds one entity per placement at its foot anchor", () => {
    const scene = createTownScene();
    populateTownLayout(scene, sprites);

    const entities = scene.list();
    expect(entities.map((entity) => entity.id).sort()).toEqual(
      TOWN_PLACEMENTS.map((placement) => placement.id).sort(),
    );
    for (const placement of TOWN_PLACEMENTS) {
      const entity = scene.get(placement.id);
      expect(entity, `缺少实体 ${placement.id}`).toBeDefined();
      expect(entity!.x).toBe(placement.x);
      expect(entity!.y).toBe(placement.y);
      expect(entity!.z).toBe(0);
      expect(entity!.visible).toBe(true);
      expect(entity!.cache).toBeDefined();
    }
  });

  it("draws the entity with the larger y on top when two share the same x", () => {
    const scene = createTownScene();
    scene.clear();
    scene.camera.snap(200, 140);

    const red = packRgba(220, 40, 40, 255);
    const blue = packRgba(40, 80, 220, 255);
    const upper = scene.add({
      id: "upper",
      cache: createSpriteCache(solidSprite(8, 8, red)),
      x: 200,
      y: 140,
      z: 0,
      shadow: false,
    });
    const lower = scene.add({
      id: "lower",
      cache: createSpriteCache(solidSprite(8, 8, blue)),
      x: 200,
      y: 144,
      z: 0,
      shadow: false,
    });

    // 两件同 x、底边 y 相差 4 像素，精灵上半部在屏幕上重叠；取重叠区里的一个像素观察。
    const foot = worldToScreen(scene.camera, 200, 140);
    const probeX = Math.round(foot.x);
    const probeY = Math.round(foot.y) - 1;
    const probe = (): number => scene.stage.buf32[probeY * LOGICAL_WIDTH + probeX];

    renderTown(scene);
    expect(probe()).toBe(blue);

    // 只交换两件的 y：现在红色那件更靠下，重叠区应变成红色，顺序跟着 y 走。
    upper.y = 144;
    lower.y = 140;
    renderTown(scene);
    expect(probe()).toBe(red);
  });

  it("keeps the ground covered with the layout populated while the camera sweeps the map", () => {
    const scene = createTownScene();
    populateTownLayout(scene, sprites);
    const bounds = scene.camera.bounds;
    if (!bounds) throw new Error("小镇场景必须带相机边界");

    const steps = 48;
    const sweeps: Array<{ from: [number, number]; to: [number, number] }> = [
      { from: [bounds.minX, bounds.minY], to: [bounds.maxX, bounds.maxY] },
      { from: [bounds.minX, bounds.maxY], to: [bounds.maxX, bounds.minY] },
    ];
    for (const sweep of sweeps) {
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = sweep.from[0] + (sweep.to[0] - sweep.from[0]) * t;
        const y = sweep.from[1] + (sweep.to[1] - sweep.from[1]) * t;
        scene.camera.snap(x, y);
        renderTown(scene, ground);
        for (const color of scene.stage.buf32) {
          if (color === BACKGROUND_COLOR) throw new Error(`相机在 ${x},${y} 露出了兜底底色`);
          if (color >>> 24 === 0) throw new Error(`相机在 ${x},${y} 出现了透明像素`);
        }
      }
    }
  });

  it("shows sakura pink on the east bank and maple orange on the west bank", () => {
    const scene = createTownScene();
    populateTownLayout(scene, sprites);

    scene.camera.snap(820, 380);
    renderTown(scene, ground);
    const pink = countPixels(
      scene.stage.buf32,
      (r, g, b) => r > 220 && b > 150 && r - g > 30,
    );

    scene.camera.snap(340, 380);
    renderTown(scene, ground);
    const orange = countPixels(
      scene.stage.buf32,
      (r, g, b) => r > 180 && g > 40 && g < 150 && b < 90 && r - b > 110,
    );

    expect(pink).toBeGreaterThan(1500);
    expect(orange).toBeGreaterThan(1000);
  });
});
