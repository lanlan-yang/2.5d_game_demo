/**
 * 俯视小镇小道具的精灵解析：四视图小件用体素烘焙图，闸门失败或四视图缺失时退回单层手绘立面。
 * 两版精灵的锚点统一取底边中心（脚下站位点），场景里可以直接当普通精灵摆放。
 */
import { packRgba, type RgbaImage, type TurntableCache } from "ply2d";
import { createTurntableCache } from "ply2d/cache";

/** 体积来源三选一：四视图雕刻烘焙、直接体素、单层手绘立面。 */
export type TownVolumeSource = "four-view" | "voxel" | "sprite";

/** 一件小道具可用的两版贴图；体素烘焙版缺失时退回单层版。 */
export interface TownPropImages {
  /** manifest 里记的体积来源；只有 four-view 且烘焙图存在时才用体素版。 */
  volumeSource: TownVolumeSource;
  /** 单层手绘立面精灵（sprite.png），永远是兜底。 */
  sprite: RgbaImage;
  /** 四视图件烘焙出的体素精灵（voxel.png）；闸门失败或没烘焙时为空。 */
  voxel?: RgbaImage;
}

/** 解析后实际用于摆放的精灵：像素图、底边中心锚点与来源。 */
export interface ResolvedTownProp {
  /** 实际要画的像素图。 */
  image: RgbaImage;
  /** 底边中心锚点横坐标（脚下站位点）。 */
  anchorX: number;
  /** 底边中心锚点纵坐标（脚下站位点）。 */
  anchorY: number;
  /** 这一版来自体素烘焙还是单层手绘立面。 */
  source: "voxel" | "sprite";
}

/**
 * 决定一件小道具实际用哪张精灵：标了 four-view 且体素烘焙图存在时用体素版，
 * 否则退回单层 sprite.png——四视图缺失或烘焙失败也不会在场景里留空白。
 * 两版精灵的锚点都取底边中心；体素烘焙图已把脚下站位点放在底边正中。
 */
export function resolveTownPropSprite(prop: TownPropImages): ResolvedTownProp {
  if (prop.volumeSource === "four-view" && prop.voxel) {
    return {
      image: prop.voxel,
      anchorX: prop.voxel.width >> 1,
      anchorY: prop.voxel.height - 1,
      source: "voxel",
    };
  }
  return {
    image: prop.sprite,
    anchorX: prop.sprite.width >> 1,
    anchorY: prop.sprite.height - 1,
    source: "sprite",
  };
}

/** 把已解析的精灵包成 ply2d 转台缓存：只烘焙一帧，按底边中心锚点落到场景网格上。 */
export function createTownPropCache(prop: ResolvedTownProp): TurntableCache {
  const { image, anchorX, anchorY } = prop;
  const size = Math.max(image.width, image.height);
  return createTurntableCache(
    (stage) => {
      for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
          const i = (y * image.width + x) * 4;
          const alpha = image.data[i + 3];
          if (alpha === 0) continue;
          const color = packRgba(image.data[i], image.data[i + 1], image.data[i + 2], alpha);
          stage.setPixel(x, y, color, 0);
        }
      }
    },
    { steps: 1, size, anchorX, anchorY, outline: false },
  );
}
