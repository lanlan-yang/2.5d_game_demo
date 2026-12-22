import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** 素材库根目录与唯一索引，测试里的路径都从这两处出发。 */
const LIBRARY_DIR = fileURLToPath(new URL("../assets/library/", import.meta.url));
const MANIFEST_PATH = fileURLToPath(new URL("../assets/manifest.json", import.meta.url));
/** 体积来源的三种取值：四视图雕刻、直接体素、单层手绘立面。 */
const VOLUME_SOURCES = ["four-view", "voxel", "sprite"];
/** 第一版溪边小景的素材，迁移后必须一件不少地留在库里。 */
const MIGRATED_IDS = [
  "key-art-01",
  "key-art-02",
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
  "stone-03",
];
/** 俯视小镇首批 13 件，素材在后续工单里填，这一票只落条目与目录。 */
const PLANNED_IDS = [
  "house-01",
  "house-02",
  "torii-01",
  "sakura-01",
  "maple-01",
  "tree-04",
  "bush-02",
  "well-01",
  "lantern-01",
  "bridge-01",
  "fence-01",
  "stone-04",
  "flower-01",
];

/** 俯视小镇整图必须抄出的六组色板，06 票逐件对色时按这六组查漂移。 */
const TOWN_PALETTE_GROUPS = ["grass", "water", "roof", "wood", "sakura", "maple"];

interface AssetEntry {
  id: string;
  type: string;
  status: string;
  scene?: string;
  volumeSource?: string;
  targetSize?: string;
  prompt?: string;
  model?: string;
  size?: string;
  palette?: Record<string, string[]>;
  files: Record<string, string>;
  processing?: Record<string, unknown>;
  migratedFrom?: Record<string, string>;
}

interface Manifest {
  version: number;
  keyArt?: Record<string, string>;
  assets: AssetEntry[];
}

async function readManifest(): Promise<Manifest> {
  return JSON.parse(await readFile(MANIFEST_PATH, "utf8")) as Manifest;
}

function entryOf(manifest: Manifest, id: string): AssetEntry {
  const asset = manifest.assets.find((candidate) => candidate.id === id);
  if (!asset) throw new Error(`manifest 里没有 ${id}`);
  return asset;
}

describe("asset library manifest", () => {
  it("keeps every asset's files inside its own directory and only lists files that really exist", async () => {
    const manifest = await readManifest();
    expect(manifest.version).toBe(2);

    const ids = new Set<string>();
    for (const asset of manifest.assets) {
      expect(ids.has(asset.id), `素材 id ${asset.id} 重复`).toBe(false);
      ids.add(asset.id);
      for (const [kind, file] of Object.entries(asset.files)) {
        // 素材库的目录名就是素材 id，文件按约定平铺在目录里，不再套子目录。
        expect(file.includes("/") || file.includes("\\"), `${asset.id} 的 ${kind} 只能是文件名`).toBe(false);
        await expect(
          access(join(LIBRARY_DIR, asset.id, file)),
          `${asset.id} 的 ${kind} 文件不存在`,
        ).resolves.toBeUndefined();
      }
    }
  });

  it("labels every sprite with one of the three volume sources and leaves whole images unlabelled", async () => {
    const manifest = await readManifest();
    for (const asset of manifest.assets) {
      // 整图只做风格参考，地面底图只是烘焙产物，两者都不是精灵，不标体积来源。
      if (asset.type === "key-art" || asset.type === "ground") {
        expect(asset.volumeSource, `${asset.id} 不是精灵，不该有体积来源`).toBeUndefined();
        continue;
      }
      expect(VOLUME_SOURCES, `${asset.id} 的体积来源取值`).toContain(asset.volumeSource);
    }
  });

  it("keeps every migrated asset traceable to the old flat path", async () => {
    const manifest = await readManifest();
    for (const id of MIGRATED_IDS) {
      const asset = entryOf(manifest, id);
      const migrated = asset.migratedFrom ?? {};
      expect(Object.keys(migrated).length, `${id} 缺少迁移来源`).toBeGreaterThan(0);
      for (const [kind, oldPath] of Object.entries(migrated)) {
        expect(asset.files[kind], `${id} 的 ${kind} 缺少新路径`).toBeTruthy();
        expect(/^(original|processed|checks)\//.test(oldPath), `${id} 的 ${kind} 迁移来源 ${oldPath}`).toBe(true);
      }
    }
  });

  it("keeps the thirteen planned town assets as empty placeholder entries", async () => {
    const manifest = await readManifest();
    for (const id of PLANNED_IDS) {
      const asset = entryOf(manifest, id);
      expect(asset.status, `${id} 状态`).toBe("planned");
      expect(asset.files, `${id} 还没有产物`).toEqual({});
      expect(asset.targetSize, `${id} 目标尺寸`).toMatch(/^\d+x\d+$/);
      expect(asset.prompt, `${id} 的 prompt 留给生成工单`).toBeUndefined();
    }
  });

  it("records prompt, model and size for every asset that already has files", async () => {
    const manifest = await readManifest();
    for (const asset of manifest.assets) {
      if (Object.keys(asset.files).length === 0) continue;
      if (asset.type === "ground") {
        // 地面由代码烘焙，没有 AI 的 prompt、模型与尺寸；来源记在 processing 里。
        expect(asset.prompt, `${asset.id} 不该有 prompt`).toBeUndefined();
        expect(asset.processing, `${asset.id} 缺少 processing`).toBeTruthy();
        continue;
      }
      expect(asset.prompt, `${asset.id} prompt`).toBeTruthy();
      expect(asset.model, `${asset.id} model`).toBeTruthy();
      expect(asset.size, `${asset.id} size`).toBeTruthy();
    }
  });

  it("locks exactly one canonical town key art with a six-group palette for the asset batch", async () => {
    const manifest = await readManifest();
    const town = manifest.assets.filter(
      (asset) => asset.type === "key-art" && asset.scene === "topdown-town",
    );
    expect(town.length, "俯视小镇至少要有两张整图草稿").toBeGreaterThanOrEqual(2);

    const canonical = town.filter((asset) => asset.status === "canonical");
    expect(canonical, "俯视小镇只能有一张定稿整图").toHaveLength(1);
    const selected = canonical[0];
    expect(manifest.keyArt?.["topdown-town"], "顶层 keyArt 要指向定稿整图").toBe(selected.id);

    const palette = selected.palette ?? {};
    for (const group of TOWN_PALETTE_GROUPS) {
      const tones = palette[group];
      expect(Array.isArray(tones), `${selected.id} 缺少 ${group} 色板`).toBe(true);
      expect(tones.length, `${selected.id} 的 ${group} 色板太少`).toBeGreaterThanOrEqual(3);
      for (const tone of tones) expect(tone, `${selected.id} 的 ${group} 色值`).toMatch(/^#[0-9a-f]{6}$/);
    }

    for (const asset of town) {
      if (asset.id === selected.id) continue;
      expect(asset.status, `${asset.id} 落选要标 not-selected`).toBe("not-selected");
    }
  });

  it("bakes the ground from the canonical town key art's tones", async () => {
    const manifest = await readManifest();
    const ground = entryOf(manifest, "ground-01");
    expect(ground.processing?.toneSource, "地面底图的草地与水面色调来源").toBe("key-art-03");
  });
});
