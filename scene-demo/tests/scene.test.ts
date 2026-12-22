import { access, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { packRgba, type RgbaImage } from "ply2d";
import { decodePng } from "ply2d/importers/png";
import type { FourViews } from "ply2d/importers/carve";
import {
  BACKGROUND_COLOR,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  WATER_FRAME_INTERVAL_MS,
  createPixelScene,
  setWaterFrame,
  stepPlantSway,
  type SceneSprites,
} from "../src/scene";

const SPRITE_PATHS = {
  sky: "../assets/processed/sky/sky-01.png",
  hills: "../assets/processed/hills/hills-01.png",
  grass: "../assets/processed/grass/grass-01.png",
  tree1: "../assets/processed/tree/tree-01.png",
  tree2: "../assets/processed/tree/tree-02.png",
  tree3: "../assets/processed/tree/tree-03.png",
  bush: "../assets/processed/bush/bush-01.png",
  clump1: "../assets/processed/clump/clump-01.png",
  clump2: "../assets/processed/clump/clump-02.png",
  clump3: "../assets/processed/clump/clump-03.png",
  stone1: "../assets/processed/stone/stone-01.png",
  stone2: "../assets/processed/stone/stone-02.png",
  water1: "../assets/processed/water/water-01.png",
  water2: "../assets/processed/water/water-02.png",
} as const;

const STONE_VIEW_PATHS = {
  top: "../assets/processed/stone/stone-03-top.png",
  side: "../assets/processed/stone/stone-03-side.png",
  front: "../assets/processed/stone/stone-03-front.png",
  back: "../assets/processed/stone/stone-03-back.png",
} as const;

const MANIFEST_PATH = fileURLToPath(new URL("../assets/manifest.json", import.meta.url));

async function loadSprite(path: string): Promise<RgbaImage> {
  const bytes = new Uint8Array(await readFile(path));
  const decoded = await decodePng(bytes);
  return { width: decoded.width, height: decoded.height, data: new Uint8ClampedArray(decoded.data) };
}

async function loadSpriteFrom(relativePath: string): Promise<RgbaImage> {
  return loadSprite(fileURLToPath(new URL(relativePath, import.meta.url)));
}

async function loadSceneSprites(): Promise<SceneSprites> {
  const [
    sky,
    hills,
    grass,
    tree1,
    tree2,
    tree3,
    bush,
    clump1,
    clump2,
    clump3,
    stone1,
    stone2,
    water1,
    water2,
  ] = await Promise.all([
    loadSpriteFrom(SPRITE_PATHS.sky),
    loadSpriteFrom(SPRITE_PATHS.hills),
    loadSpriteFrom(SPRITE_PATHS.grass),
    loadSpriteFrom(SPRITE_PATHS.tree1),
    loadSpriteFrom(SPRITE_PATHS.tree2),
    loadSpriteFrom(SPRITE_PATHS.tree3),
    loadSpriteFrom(SPRITE_PATHS.bush),
    loadSpriteFrom(SPRITE_PATHS.clump1),
    loadSpriteFrom(SPRITE_PATHS.clump2),
    loadSpriteFrom(SPRITE_PATHS.clump3),
    loadSpriteFrom(SPRITE_PATHS.stone1),
    loadSpriteFrom(SPRITE_PATHS.stone2),
    loadSpriteFrom(SPRITE_PATHS.water1),
    loadSpriteFrom(SPRITE_PATHS.water2),
  ]);
  return {
    sky,
    hills,
    grass,
    trees: [tree1, tree2, tree3],
    bush,
    clumps: [clump1, clump2, clump3],
    stones: [stone1, stone2],
    waterFrames: [water1, water2],
  };
}

async function loadStoneViews(): Promise<FourViews> {
  const [top, side, front, back] = await Promise.all([
    loadSpriteFrom(STONE_VIEW_PATHS.top),
    loadSpriteFrom(STONE_VIEW_PATHS.side),
    loadSpriteFrom(STONE_VIEW_PATHS.front),
    loadSpriteFrom(STONE_VIEW_PATHS.back),
  ]);
  return { top, side, front, back };
}

/** 把一张精灵按屏幕左上角坐标叠到期望画面上，只覆盖非透明像素。 */
function compositeLayer(out: Uint32Array, sprite: RgbaImage, left: number, top: number): void {
  for (let y = 0; y < sprite.height; y++) {
    const screenY = top + y;
    if (screenY < 0 || screenY >= LOGICAL_HEIGHT) continue;
    for (let x = 0; x < sprite.width; x++) {
      const screenX = left + x;
      if (screenX < 0 || screenX >= LOGICAL_WIDTH) continue;
      const i = (y * sprite.width + x) * 4;
      const alpha = sprite.data[i + 3];
      if (alpha === 0) continue;
      out[screenY * LOGICAL_WIDTH + screenX] = packRgba(
        sprite.data[i],
        sprite.data[i + 1],
        sprite.data[i + 2],
        alpha,
      );
    }
  }
}

/** 把精灵左右翻转，用来拼出场景里接在溪流左端的镜像副本。 */
function mirrorOf(sprite: RgbaImage): RgbaImage {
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

/**
 * 按天空 → 远景山丘 → 草地 → 溪水 → 花草 → 灌木 → 树 → 前景石头的层次手工合成期望画面。
 * 屏幕坐标全部写成固定值，不复用场景代码里的摆位公式。
 */
function expectedFrame(sprites: SceneSprites, waterFrame: RgbaImage): Uint32Array {
  const out = new Uint32Array(LOGICAL_WIDTH * LOGICAL_HEIGHT).fill(BACKGROUND_COLOR);
  compositeLayer(out, sprites.sky, 0, 0);
  compositeLayer(out, sprites.hills, 0, 35);
  compositeLayer(out, sprites.grass, 0, 62);
  // 溪流横贯画面：原帧右端伸出画布外，左端由镜像副本接上，两端都不出现竖直硬切口。
  compositeLayer(out, mirrorOf(waterFrame), -30, 61);
  compositeLayer(out, waterFrame, 150, 61);
  // 花草丛（按底边从高到低绘制）：clump-03 → clump-01 → clump-02。
  compositeLayer(out, sprites.clumps[2], 208, 126);
  compositeLayer(out, sprites.clumps[0], 34, 126);
  compositeLayer(out, sprites.clumps[1], 176, 123);
  compositeLayer(out, sprites.bush, 150, 125);
  compositeLayer(out, sprites.trees[0], 70, 77);
  compositeLayer(out, sprites.trees[1], 246, 115);
  compositeLayer(out, sprites.trees[2], 292, 113);
  compositeLayer(out, sprites.stones[0], 42, 157);
  compositeLayer(out, sprites.stones[1], 198, 163);
  return out;
}

describe("processed single sprites", () => {
  it("fit the 320x180 grid, keep transparency and stay within the 32-color palette", async () => {
    const sprites = await loadSceneSprites();
    const expectedSizes: Array<[string, RgbaImage, number, number]> = [
      ["sky-01", sprites.sky, 320, 180],
      ["hills-01", sprites.hills, 320, 56],
      ["grass-01", sprites.grass, 320, 118],
      ["water-01", sprites.waterFrames[0], 180, 76],
      ["water-02", sprites.waterFrames[1], 180, 76],
      ["tree-01", sprites.trees[0], 69, 72],
      ["tree-02", sprites.trees[1], 44, 52],
      ["tree-03", sprites.trees[2], 28, 56],
      ["bush-01", sprites.bush, 32, 23],
      ["clump-01", sprites.clumps[0], 28, 17],
      ["clump-02", sprites.clumps[1], 28, 22],
      ["clump-03", sprites.clumps[2], 28, 15],
      ["stone-01", sprites.stones[0], 28, 18],
      ["stone-02", sprites.stones[1], 32, 16],
    ];

    for (const [id, sprite, width, height] of expectedSizes) {
      expect(sprite.width, `${id} 宽度`).toBe(width);
      expect(sprite.height, `${id} 高度`).toBe(height);
      let transparent = 0;
      let opaque = 0;
      const colors = new Set<number>();
      for (let i = 0; i < sprite.data.length; i += 4) {
        if (sprite.data[i + 3] === 0) {
          transparent++;
        } else {
          opaque++;
          colors.add((sprite.data[i] << 16) | (sprite.data[i + 1] << 8) | sprite.data[i + 2]);
        }
      }
      expect(opaque, `${id} 非透明像素`).toBeGreaterThan(0);
      expect(colors.size, `${id} 颜色数`).toBeLessThanOrEqual(32);
      if (id === "sky-01") {
        expect(transparent).toBe(0);
      } else {
        expect(transparent, `${id} 透明通道`).toBeGreaterThan(0);
      }
    }
  });
});

describe("manifest completeness", () => {
  it("records prompt, model, size and files for every asset", async () => {
    const manifest = JSON.parse(await readFile(MANIFEST_PATH, "utf8")) as {
      assets: Array<{
        id: string;
        file: string;
        processedFile?: string;
        prompt?: string;
        model?: string;
        size?: string;
      }>;
    };
    const ids = manifest.assets.map((asset) => asset.id);
    for (const required of [
      "key-art-01",
      "sky-01",
      "hills-01",
      "grass-01",
      "water-01",
      "water-02",
      "tree-01",
      "tree-02",
      "tree-03",
      "bush-01",
      "clump-01",
      "clump-02",
      "clump-03",
      "stone-01",
      "stone-02",
      "stone-03-top",
      "stone-03-side",
      "stone-03-front",
      "stone-03-back",
    ]) {
      expect(ids, `manifest 缺少 ${required}`).toContain(required);
    }
    for (const asset of manifest.assets) {
      expect(asset.prompt, `${asset.id} prompt`).toBeTruthy();
      expect(asset.model, `${asset.id} model`).toBeTruthy();
      expect(asset.size, `${asset.id} size`).toBeTruthy();
      await expect(access(new URL(`../assets/${asset.file}`, import.meta.url))).resolves.toBeUndefined();
      if (asset.processedFile) {
        await expect(access(new URL(`../assets/${asset.processedFile}`, import.meta.url))).resolves.toBeUndefined();
      }
    }
  });
});

describe("pixel scene composition", () => {
  it("renders the complete static scene with the full occlusion order on the 320x180 stage", async () => {
    const sprites = await loadSceneSprites();
    const scene = createPixelScene(sprites);
    setWaterFrame(scene, 0);
    scene.render();

    expect(scene.stage.aw).toBe(320);
    expect(scene.stage.ah).toBe(180);

    const expected = expectedFrame(sprites, sprites.waterFrames[0]);
    expect(Array.from(scene.stage.buf32)).toEqual(Array.from(expected));
  });

  it("alternates two aligned water frames so only the stream region changes", async () => {
    const sprites = await loadSceneSprites();
    const [waterFrame0, waterFrame1] = sprites.waterFrames;
    expect(waterFrame0.width).toBe(waterFrame1.width);
    expect(waterFrame0.height).toBe(waterFrame1.height);

    const scene = createPixelScene(sprites);
    expect(scene.get("water-01")?.visible).toBe(true);
    expect(scene.get("water-01b")?.visible).toBe(true);
    expect(scene.get("water-02")?.visible).toBe(false);
    expect(scene.get("water-02b")?.visible).toBe(false);

    setWaterFrame(scene, 0);
    scene.render();
    const snap0 = new Uint32Array(scene.stage.buf32);

    setWaterFrame(scene, 1);
    expect(scene.get("water-01")?.visible).toBe(false);
    expect(scene.get("water-01b")?.visible).toBe(false);
    expect(scene.get("water-02")?.visible).toBe(true);
    expect(scene.get("water-02b")?.visible).toBe(true);
    scene.render();
    const snap1 = new Uint32Array(scene.stage.buf32);

    // 两帧都要逐像素对齐到同一位置，只有溪水区域随帧变化。
    expect(Array.from(snap0)).toEqual(Array.from(expectedFrame(sprites, waterFrame0)));
    expect(Array.from(snap1)).toEqual(Array.from(expectedFrame(sprites, waterFrame1)));

    // 溪流底边中心落在 (240,136)，76 像素高的精灵上边缘在 y=61，两帧共用同一竖直区间。
    const originY = 61;

    let changed = 0;
    for (let y = 0; y < LOGICAL_HEIGHT; y++) {
      for (let x = 0; x < LOGICAL_WIDTH; x++) {
        if (snap0[y * LOGICAL_WIDTH + x] === snap1[y * LOGICAL_WIDTH + x]) continue;
        changed++;
        const insideWater = y >= originY && y < originY + waterFrame0.height;
        expect(insideWater).toBe(true);
      }
    }
    expect(changed).toBeGreaterThan(500);
  });

  it("keeps the stream running past both canvas edges without a straight cut", async () => {
    const sprites = await loadSceneSprites();
    const scene = createPixelScene(sprites);
    setWaterFrame(scene, 0);
    scene.render();

    // 水面是偏蓝的像素：B 通道明显高于 R，且整体够亮。packRgba 低位起依次是 R、G、B、A。
    const isWater = (color: number): boolean => {
      const r = color & 0xff;
      const b = (color >>> 16) & 0xff;
      return b > 140 && b > r + 40;
    };

    let leftEdgeRows = 0;
    let rightEdgeRows = 0;
    for (let y = 0; y < LOGICAL_HEIGHT; y++) {
      if (isWater(scene.stage.buf32[y * LOGICAL_WIDTH])) leftEdgeRows++;
      if (isWater(scene.stage.buf32[y * LOGICAL_WIDTH + LOGICAL_WIDTH - 1])) rightEdgeRows++;
    }
    expect(leftEdgeRows, "溪流左端延伸到画布外").toBeGreaterThan(10);
    expect(rightEdgeRows, "溪流右端延伸到画布外").toBeGreaterThan(10);
  });

  it("keeps the water frame interval within 2 to 4 fps", () => {
    const fps = 1000 / WATER_FRAME_INTERVAL_MS;
    expect(fps).toBeGreaterThanOrEqual(2);
    expect(fps).toBeLessThanOrEqual(4);
  });
});

describe("light motion", () => {
  const PLANT_IDS = ["clump-01", "clump-02", "clump-03", "bush-01", "tree-01", "tree-02", "tree-03"];
  const STILL_IDS = [
    "sky-01",
    "hills-01",
    "grass-01",
    "water-01",
    "water-01b",
    "water-02",
    "water-02b",
    "stone-01",
    "stone-02",
  ];

  it("bends grass and trees from fixed roots by switching prebaked sway frames", async () => {
    const sprites = await loadSceneSprites();
    const scene = createPixelScene(sprites);
    scene.render();
    const restFrame = Array.from(scene.stage.buf32);

    const base = new Map(
      scene.list().map((entity) => [entity.id, { x: entity.x, y: entity.y, cache: entity.cache, yaw: entity.yaw }]),
    );
    const seenYaw = new Map(PLANT_IDS.map((id) => [id, new Set<number>()]));
    let sawRenderedMove = false;
    let sawRootAnchoredBend = false;
    const dt = 1 / 60;

    // clump-01 位于 (34,126)，28×17，与其它植物不重叠，适合逐像素检查根部不动、上部弯曲。
    const clump = sprites.clumps[0];
    const clumpLeft = 34;
    const clumpTop = 126;
    const clumpRootY = clumpTop + clump.height - 1;
    let rootLocalX = 0;
    for (let x = 0; x < clump.width; x++) {
      if (clump.data[((clump.height - 1) * clump.width + x) * 4 + 3] > 0) {
        rootLocalX = x;
        break;
      }
    }
    const rootPixelIndex = clumpRootY * LOGICAL_WIDTH + clumpLeft + rootLocalX;
    const restRootColor = restFrame[rootPixelIndex];

    // 步进 12 秒，覆盖各种风相位，确认每株植物都弯过、幅度很克制，且不再整体平移。
    for (let step = 1; step <= 60 * 12; step++) {
      stepPlantSway(scene, step * dt, dt);
      for (const id of PLANT_IDS) {
        const entity = scene.get(id);
        const start = base.get(id);
        expect(entity, id).toBeDefined();
        expect(start, id).toBeDefined();
        if (!entity || !start) continue;
        // 微摆靠切换预烘焙弯曲帧，实体位置不动，缓存对象也不重建。
        expect(entity.x, `${id} 不再整体横移`).toBe(start.x);
        expect(entity.y, `${id} 纵向不动`).toBe(start.y);
        expect(entity.cache, `${id} 缓存复用`).toBe(start.cache);
        expect(Number.isFinite(entity.yaw), `${id} 弯曲帧有效`).toBe(true);
        seenYaw.get(id)?.add(Number(entity.yaw.toFixed(5)));
      }
      for (const id of STILL_IDS) {
        const entity = scene.get(id);
        const start = base.get(id);
        expect(entity?.x, `${id} 不摆动`).toBe(start?.x);
        expect(entity?.y, `${id} 不摆动`).toBe(start?.y);
        expect(entity?.yaw, `${id} 不摆动`).toBe(start?.yaw);
      }
      if (!sawRootAnchoredBend) {
        const clumpEntity = scene.get("clump-01");
        if (clumpEntity && clumpEntity.yaw !== 0) {
          scene.render();
          let upperChanged = false;
          for (let y = clumpTop; y < clumpRootY && !upperChanged; y++) {
            for (let x = clumpLeft - 2; x <= clumpLeft + clump.width + 1; x++) {
              if (scene.stage.buf32[y * LOGICAL_WIDTH + x] !== restFrame[y * LOGICAL_WIDTH + x]) {
                upperChanged = true;
                break;
              }
            }
          }
          if (upperChanged) {
            expect(scene.stage.buf32[rootPixelIndex], "根部像素固定").toBe(restRootColor);
            expect(Array.from(scene.stage.buf32), "微摆要反映到渲染结果").not.toEqual(restFrame);
            sawRootAnchoredBend = true;
            sawRenderedMove = true;
          }
        }
      }
    }

    for (const id of PLANT_IDS) {
      expect(seenYaw.get(id)?.size ?? 0, `${id} 至少切换过 3 个弯曲帧`).toBeGreaterThanOrEqual(3);
    }
    expect(sawRootAnchoredBend).toBe(true);
    expect(sawRenderedMove).toBe(true);
  });
});

describe("stone sprite stacking experiment", () => {
  it("keeps the four carved views transparent and within the 32-color palette", async () => {
    const views = await loadStoneViews();
    const expectedSizes: Array<[string, RgbaImage, number, number]> = [
      ["top", views.top, 30, 20],
      ["side", views.side, 20, 11],
      ["front", views.front, 30, 11],
      ["back", views.back, 30, 11],
    ];
    for (const [view, image, width, height] of expectedSizes) {
      expect(image.width, `${view} 宽度`).toBe(width);
      expect(image.height, `${view} 高度`).toBe(height);
      let transparent = 0;
      let opaque = 0;
      const colors = new Set<number>();
      for (let i = 0; i < image.data.length; i += 4) {
        if (image.data[i + 3] === 0) {
          transparent++;
        } else {
          opaque++;
          colors.add((image.data[i] << 16) | (image.data[i + 1] << 8) | image.data[i + 2]);
        }
      }
      expect(opaque, `${view} 非透明像素`).toBeGreaterThan(0);
      expect(transparent, `${view} 透明通道`).toBeGreaterThan(0);
      expect(colors.size, `${view} 颜色数`).toBeLessThanOrEqual(32);
    }
  });

  it("bakes the carved volume into the second stone sprite without touching other sprites", async () => {
    const sprites = await loadSceneSprites();
    const stoneViews = await loadStoneViews();

    const baseline = createPixelScene(sprites);
    baseline.render();
    expect(baseline.get("stone-02"), "不传四视图时保留单层石头").toBeDefined();
    expect(baseline.get("stone-02-stack")).toBeUndefined();
    const baselineFrame = new Uint32Array(baseline.stage.buf32);

    const scene = createPixelScene({ ...sprites, stoneViews });
    scene.render();

    // 立体石头替换第二块单层石头，其余精灵 id 不变。
    expect(scene.get("stone-02")).toBeUndefined();
    const stacked = scene.get("stone-02-stack");
    expect(stacked).toBeDefined();
    expect(stacked?.cache).toBeDefined();
    expect(stacked?.volume).toBeUndefined();

    // 用缓存精灵的跨度算出立体石头实际覆盖的屏幕矩形；石头摆位底边中心是 (214,178)。
    // 旧单层石头和新立体石头形状不同，比较区域取两者的并集，避免把旧石头露出的边缘算成“其他精灵”。
    const span = stacked!.cache!.get(0);
    expect(span.px.length, "立体石头非透明像素").toBeGreaterThan(200);
    const oldSpan = baseline.get("stone-02")!.cache!.get(0);
    const x0 = 214 + Math.min(span.minDx, oldSpan.minDx) - 1;
    const x1 = 214 + Math.max(span.maxDx, oldSpan.maxDx) + 1;
    const y0 = 178 + Math.min(span.minDy, oldSpan.minDy) - 1;
    const y1 = 178 + Math.max(span.maxDy, oldSpan.maxDy) + 1;

    let outsideChanges = 0;
    let insideChanges = 0;
    for (let y = 0; y < LOGICAL_HEIGHT; y++) {
      for (let x = 0; x < LOGICAL_WIDTH; x++) {
        const i = y * LOGICAL_WIDTH + x;
        if (scene.stage.buf32[i] === baselineFrame[i]) continue;
        if (x >= x0 && x <= x1 && y >= y0 && y <= y1) insideChanges++;
        else outsideChanges++;
      }
    }
    expect(outsideChanges, "石头以外的精灵不受影响").toBe(0);
    expect(insideChanges, "石头区域被立体精灵替换").toBeGreaterThan(100);
  });
});
