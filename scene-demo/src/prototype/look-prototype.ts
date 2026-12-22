// 原型，用完就丢：回答「星露谷式俯视布局 + 八方旅人 HD-2D 光影」在 320×180 的零 WebGL 画布上成不成立。
// 用 ?variant=A|B|C 切换，也可以点左下角悬浮条的箭头（键盘左右键同样可以）：
//   A 星露谷基线：完全不做后处理，锐利的白天像素，作为对照组
//   B 白日光影：暖高光/冷阴影分级、窗口透光、水面反光、纵深雾、轻暗角
//   C 黄昏移轴：日落调、长投影、上下景深虚化、浮尘、重暗角
//
// 这个文件刻意不接 ply2d：后处理只作用在最终像素上，跟谁画的无关，原型只需要一张能看的画面。
// 没有测试、没有错误处理、没有抽象，用完连页面一起丢。

import tree1Url from "../../assets/processed/tree/tree-01.png";
import tree2Url from "../../assets/processed/tree/tree-02.png";
import bushUrl from "../../assets/processed/bush/bush-01.png";
import clump1Url from "../../assets/processed/clump/clump-01.png";
import clump3Url from "../../assets/processed/clump/clump-03.png";
import stoneUrl from "../../assets/processed/stone/stone-01.png";

/** 一张 RGBA 像素图，坐标原点在左上角。 */
interface Img {
  w: number;
  h: number;
  d: Uint8ClampedArray;
}

type Rgb = readonly [number, number, number];

const LOGICAL_W = 320;
const LOGICAL_H = 180;

/** 溪流在地图上的横向范围；水面反光按它定位。 */
const WATER = { x0: 244, x1: 312 };

/** 石板路（同时也是木桥）的纵向范围。 */
const PATH = { y0: 124, y1: 140 };

/** 光源：先是房子窗户，后处理里的透光按它扩散。 */
interface Light {
  x: number;
  y: number;
  radius: number;
  color: Rgb;
}

/** 场景里每个物体的脚下站位点，长投影与景深都要用。 */
interface Foot {
  x: number;
  y: number;
  width: number;
}

function makeImage(w: number, h: number): Img {
  return { w, h, d: new Uint8ClampedArray(w * h * 4) };
}

function setPixel(img: Img, x: number, y: number, c: Rgb, alpha = 1): void {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h || alpha <= 0) return;
  const i = (y * img.w + x) * 4;
  const a = alpha > 1 ? 1 : alpha;
  if (a >= 1) {
    img.d[i] = c[0];
    img.d[i + 1] = c[1];
    img.d[i + 2] = c[2];
    img.d[i + 3] = 255;
    return;
  }
  const inv = 1 - a;
  img.d[i] = img.d[i] * inv + c[0] * a;
  img.d[i + 1] = img.d[i + 1] * inv + c[1] * a;
  img.d[i + 2] = img.d[i + 2] * inv + c[2] * a;
  img.d[i + 3] = 255;
}

/** 加法光：把颜色往上叠，用来画窗口透光、水面反光和浮尘。 */
function addPixel(img: Img, x: number, y: number, c: Rgb, amount: number): void {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h || amount <= 0) return;
  const i = (y * img.w + x) * 4;
  img.d[i] = img.d[i] + c[0] * amount;
  img.d[i + 1] = img.d[i + 1] + c[1] * amount;
  img.d[i + 2] = img.d[i + 2] + c[2] * amount;
  img.d[i + 3] = 255;
}

function fillRect(img: Img, x: number, y: number, w: number, h: number, c: Rgb): void {
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) setPixel(img, xx, yy, c);
  }
}

/** 确定性伪随机，保证每次打开看到的噪点位置一致，方便来回比对。 */
function makeRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 抖动噪点：在矩形里随机撒几种颜色，模仿像素画的手工颗粒。 */
function ditherRect(img: Img, x: number, y: number, w: number, h: number, colors: Rgb[], seed: number): void {
  const rnd = makeRandom(seed);
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      setPixel(img, xx, yy, colors[Math.floor(rnd() * colors.length)]);
    }
  }
}

/** 把一张带透明通道的精灵贴到目标图上，按 alpha 混合。 */
function blit(dst: Img, src: Img, left: number, top: number): void {
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const i = (y * src.w + x) * 4;
      const a = src.d[i + 3] / 255;
      if (a === 0) continue;
      setPixel(dst, left + x, top + y, [src.d[i], src.d[i + 1], src.d[i + 2]], a);
    }
  }
}

/** 从处理后的 PNG 读成像素数据。 */
async function loadSprite(url: string): Promise<Img> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("没有 2D 画布");
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { w: canvas.width, h: canvas.height, d: pixels.data };
}

/* ------------------------------ 临时素材 ------------------------------ */

/**
 * 程序画一栋木屋当替身：屋顶 + 木板墙 + 门 + 两扇暖色窗。
 * 真实素材在 06 号票里由 AI 生成，这里只是为了让「光影」有东西可打。
 */
function buildHouse(): { img: Img; lights: Light[] } {
  const w = 96;
  const h = 78;
  const img = makeImage(w, h);
  const wall: Rgb = [154, 107, 66];
  const wallDark: Rgb = [124, 84, 50];
  const roof: Rgb = [138, 59, 52];
  const roofDark: Rgb = [109, 44, 40];
  const roofRidge: Rgb = [192, 90, 73];

  // 屋顶：横向瓦垄 + 屋脊高光 + 檐口压边
  for (let y = 0; y < 36; y++) {
    for (let x = 0; x < w; x++) {
      const ridge = y < 5;
      const band = y % 6 < 2;
      setPixel(img, x, y, ridge ? roofRidge : band ? roofDark : roof);
    }
  }
  fillRect(img, 0, 34, w, 2, roofDark);

  // 墙体：竖木板 + 檐下阴影
  for (let y = 36; y < 74; y++) {
    for (let x = 4; x < w - 4; x++) {
      const plank = x % 5 === 0;
      const underEave = y < 41;
      setPixel(img, x, y, underEave ? wallDark : plank ? wallDark : wall);
    }
  }

  // 地基
  ditherRect(img, 4, 74, w - 8, 4, [[90, 70, 52], [74, 58, 44]], 7);

  // 门
  fillRect(img, 42, 50, 14, 24, [91, 58, 36]);
  fillRect(img, 44, 52, 10, 20, [58, 36, 22]);
  fillRect(img, 52, 62, 2, 2, [214, 178, 96]);

  // 两扇窗：白天也留一点暖光，后处理会让它「透」出来
  const windows: Rgb = [255, 217, 138];
  for (const wx of [14, 70]) {
    fillRect(img, wx, 46, 14, 13, [107, 74, 47]);
    fillRect(img, wx + 2, 48, 10, 9, windows);
    fillRect(img, wx + 6, 48, 2, 9, [107, 74, 47]);
  }

  return {
    img,
    lights: [
      { x: 21, y: 52, radius: 40, color: [255, 196, 110] },
      { x: 77, y: 52, radius: 40, color: [255, 196, 110] },
    ],
  };
}

/** 程序画一座鸟居：两根红柱 + 笠木 + 贯 + 匾额。 */
function buildTorii(): Img {
  const w = 48;
  const h = 42;
  const img = makeImage(w, h);
  const red: Rgb = [178, 58, 47];
  const redDark: Rgb = [138, 40, 33];

  for (let x = 0; x < w; x++) {
    const lift = x < 6 || x > w - 7 ? 2 : 0;
    for (let y = 2 - lift; y < 9 - lift; y++) {
      setPixel(img, x, y, y < 4 - lift ? redDark : red);
    }
  }
  fillRect(img, 6, 12, w - 12, 4, red);
  fillRect(img, 20, 5, 9, 8, [58, 40, 30]);

  for (const px of [8, w - 13]) {
    for (let y = 9; y < h; y++) {
      for (let x = px; x < px + 5; x++) setPixel(img, x, y, x === px + 4 ? redDark : red);
    }
  }
  return img;
}

/* ------------------------------ 场景合成 ------------------------------ */

interface TownScene {
  img: Img;
  lights: Light[];
  feet: Foot[];
}

/**
 * 拼一张 320×180 的替身小镇：草地、石板路、右侧溪流与木桥，再按脚下 y 排序摆房屋、鸟居、树、灌木、石头。
 * `longShadows` 打开时先给每个物体画一道斜向左下的长投影，供黄昏变体使用。
 */
function composeTown(sprites: Map<string, Img>, longShadows: boolean): TownScene {
  const img = makeImage(LOGICAL_W, LOGICAL_H);
  const lights: Light[] = [];
  const feet: Foot[] = [];

  // 草地：三色抖动铺满，避免大片纯色死板
  ditherRect(img, 0, 0, LOGICAL_W, LOGICAL_H, [[95, 158, 74], [86, 146, 68], [106, 170, 82]], 11);
  // 溪流右移之前先把岸边的沙土铺出来
  ditherRect(img, WATER.x0 - 6, 0, WATER.x1 - WATER.x0 + 12, LOGICAL_H, [[203, 185, 138], [186, 167, 124]], 21);

  // 溪流：深水打底，叠加横向波纹与亮边
  fillRect(img, WATER.x0, 0, WATER.x1 - WATER.x0, LOGICAL_H, [47, 107, 176]);
  const rnd = makeRandom(31);
  for (let y = 0; y < LOGICAL_H; y += 3) {
    const offset = Math.floor(rnd() * 8);
    for (let x = WATER.x0 + 4 + offset; x < WATER.x1 - 2; x += 11) {
      const len = 3 + Math.floor(rnd() * 5);
      for (let i = 0; i < len; i++) setPixel(img, x + i, y, i < 2 ? [127, 196, 232] : [63, 134, 207]);
    }
  }
  fillRect(img, WATER.x0, 0, 2, LOGICAL_H, [36, 82, 140]);
  fillRect(img, WATER.x1 - 2, 0, 2, LOGICAL_H, [36, 82, 140]);

  // 石板路：横向贯穿，溪流那一段由木桥覆盖
  ditherRect(img, 0, PATH.y0, WATER.x0, PATH.y1 - PATH.y0, [[169, 160, 140], [148, 140, 122], [186, 177, 156]], 41);

  // 木桥
  for (let y = PATH.y0; y < PATH.y1; y++) {
    for (let x = WATER.x0 - 4; x < WATER.x1 + 4; x++) {
      const plank = (y - PATH.y0) % 4 === 0;
      setPixel(img, x, y, plank ? [109, 71, 40] : y === PATH.y0 ? [217, 192, 138] : [138, 95, 59]);
    }
  }

  const house = buildHouse();
  const torii = buildTorii();

  const items: Array<{ foot: Foot; draw: () => void }> = [];

  const pushSprite = (id: string, baseX: number, baseY: number): void => {
    const sprite = sprites.get(id);
    if (!sprite) return;
    const left = baseX - (sprite.w >> 1);
    const top = baseY - sprite.h;
    items.push({
      foot: { x: baseX, y: baseY, width: sprite.w },
      draw: () => blit(img, sprite, left, top),
    });
  };

  items.push({
    foot: { x: 60, y: 124, width: 96 },
    draw: () => {
      blit(img, house.img, 60 - 48, 124 - house.img.h);
      for (const light of house.lights) {
        lights.push({ ...light, x: 60 - 48 + light.x, y: 124 - house.img.h + light.y });
      }
    },
  });
  items.push({
    foot: { x: 176, y: 122, width: 48 },
    draw: () => blit(img, torii, 176 - 24, 122 - torii.h),
  });
  pushSprite("tree-01", 232, 130);
  pushSprite("tree-02", 126, 176);
  pushSprite("bush-01", 108, 142);
  pushSprite("clump-01", 26, 152);
  pushSprite("clump-03", 198, 162);
  pushSprite("stone-01", 88, 156);

  items.sort((a, b) => a.foot.y - b.foot.y);
  for (const item of items) {
    if (longShadows) drawLongShadow(img, item.foot);
    item.draw();
    feet.push(item.foot);
  }
  return { img, lights, feet };
}

/** 斜向左下的长投影：越远越淡，用来给黄昏变体撑出「低角度阳光」。 */
function drawLongShadow(img: Img, foot: Foot): void {
  const length = 34;
  for (let i = 0; i < length; i++) {
    const alpha = 0.55 * (1 - i / length);
    const y = foot.y + Math.round(i * 0.42);
    const halfW = Math.max(2, (foot.width >> 1) - Math.round(i * 0.35));
    for (let x = foot.x - halfW - i; x <= foot.x + halfW - i; x++) {
      setPixel(img, x, y, [40, 34, 62], alpha);
    }
  }
}

/* ------------------------------ 后处理 ------------------------------ */

/** 白日光影：暗部偏冷、亮部偏暖，再抬一点饱和。 */
function gradeSunlit(img: Img): void {
  for (let i = 0; i < img.d.length; i += 4) {
    const r = img.d[i];
    const g = img.d[i + 1];
    const b = img.d[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const t = lum / 255;
    const shadow = t < 0.5 ? 0.12 * (1 - t * 2) : 0;
    const high = t > 0.5 ? 0.1 * (t - 0.5) * 2 : 0;
    img.d[i] = r + (92 - r) * shadow + (255 - r) * high;
    img.d[i + 1] = g + (116 - g) * shadow + (236 - g) * high;
    img.d[i + 2] = b + (168 - b) * shadow + (190 - b) * high;
    img.d[i] = lum + (img.d[i] - lum) * 1.12;
    img.d[i + 1] = lum + (img.d[i + 1] - lum) * 1.12;
    img.d[i + 2] = lum + (img.d[i + 2] - lum) * 1.12;
  }
}

/** 黄昏移轴：暗部压成紫、亮部烤成橙，整体提对比。 */
function gradeSunset(img: Img): void {
  for (let i = 0; i < img.d.length; i += 4) {
    let r = img.d[i];
    let g = img.d[i + 1];
    let b = img.d[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const t = lum / 255;
    const shadow = 0.34 * (1 - t);
    const high = 0.46 * t;
    r = r + (58 - r) * shadow + (255 - r) * high;
    g = g + (44 - g) * shadow + (150 - g) * high;
    b = b + (92 - b) * shadow + (90 - b) * high;
    const gray = 0.299 * r + 0.587 * g + 0.114 * b;
    r = gray + (r - gray) * 1.22;
    g = gray + (g - gray) * 1.22;
    b = gray + (b - gray) * 1.22;
    img.d[i] = 128 + (r - 128) * 1.16;
    img.d[i + 1] = 128 + (g - 128) * 1.16;
    img.d[i + 2] = 128 + (b - 128) * 1.16;
  }
  // 金色时刻：整体压蓝抬红，再补一层暖雾，让「黄昏」不只是一层淡淡的滤镜
  for (let i = 0; i < img.d.length; i += 4) {
    img.d[i] = img.d[i] * 1.2 + 14;
    img.d[i + 1] = img.d[i + 1] * 1.03 + 4;
    img.d[i + 2] = img.d[i + 2] * 0.66;
  }
}

/** 纵深雾：越靠画面上方越远，越往雾色靠。 */
function depthFog(img: Img, color: Rgb, strength: number): void {
  for (let y = 0; y < img.h; y++) {
    const t = Math.pow(1 - y / img.h, 1.6) * strength;
    for (let x = 0; x < img.w; x++) {
      const i = (y * img.w + x) * 4;
      img.d[i] += (color[0] - img.d[i]) * t;
      img.d[i + 1] += (color[1] - img.d[i + 1]) * t;
      img.d[i + 2] += (color[2] - img.d[i + 2]) * t;
    }
  }
}

/** 径向暗角。 */
function vignette(img: Img, strength: number): void {
  const cx = img.w / 2;
  const cy = img.h / 2;
  const maxD = Math.hypot(cx, cy);
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const d = Math.hypot(x - cx, y - cy) / maxD;
      const k = 1 - strength * d * d;
      const i = (y * img.w + x) * 4;
      img.d[i] *= k;
      img.d[i + 1] *= k;
      img.d[i + 2] *= k;
    }
  }
}

/** 窗口透光：以光源为中心做平方衰减的加法光。 */
function glow(img: Img, lights: Light[], strength: number): void {
  for (const light of lights) {
    for (let y = light.y - light.radius; y <= light.y + light.radius; y++) {
      for (let x = light.x - light.radius; x <= light.x + light.radius; x++) {
        const d = Math.hypot(x - light.x, y - light.y) / light.radius;
        if (d >= 1) continue;
        const amount = (1 - d) * (1 - d) * strength;
        addPixel(img, x, y, light.color, amount);
      }
    }
  }
}

/** 水面反光：在溪流范围内撒竖向的暖色高光。 */
function waterSpecular(img: Img, color: Rgb, strength: number): void {
  const rnd = makeRandom(57);
  for (let y = 4; y < img.h - 4; y += 7) {
    const x = WATER.x0 + 6 + Math.floor(rnd() * (WATER.x1 - WATER.x0 - 12));
    const len = 2 + Math.floor(rnd() * 4);
    for (let i = 0; i < len; i++) addPixel(img, x + i, y, color, strength * (1 - i / len));
  }
}

/** 一次 3×3 均值模糊，多次叠加近似越模糊。 */
function blurOnce(src: Img): Img {
  const out = makeImage(src.w, src.h);
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const sx = x + dx;
          const sy = y + dy;
          if (sx < 0 || sy < 0 || sx >= src.w || sy >= src.h) continue;
          const i = (sy * src.w + sx) * 4;
          r += src.d[i];
          g += src.d[i + 1];
          b += src.d[i + 2];
          n++;
        }
      }
      const i = (y * src.w + x) * 4;
      out.d[i] = r / n;
      out.d[i + 1] = g / n;
      out.d[i + 2] = b / n;
      out.d[i + 3] = 255;
    }
  }
  return out;
}

/** 移轴景深：中间一条带子保持清晰，越往上下越虚。 */
function tiltShift(img: Img, focusY: number, band: number, maxMix: number): void {
  let blurred = img;
  for (let i = 0; i < 8; i++) blurred = blurOnce(blurred);
  for (let y = 0; y < img.h; y++) {
    const dist = Math.abs(y - focusY);
    if (dist <= band) continue;
    const mix = Math.min(1, ((dist - band) / (img.h * 0.5 - band)) * maxMix);
    if (mix <= 0.01) continue;
    for (let x = 0; x < img.w; x++) {
      const i = (y * img.w + x) * 4;
      img.d[i] += (blurred.d[i] - img.d[i]) * mix;
      img.d[i + 1] += (blurred.d[i + 1] - img.d[i + 1]) * mix;
      img.d[i + 2] += (blurred.d[i + 2] - img.d[i + 2]) * mix;
    }
  }
}

/** 浮尘：几点暖色微粒，给黄昏画面加空气感。 */
function dust(img: Img, seed: number, count: number): void {
  const rnd = makeRandom(seed);
  for (let n = 0; n < count; n++) {
    const x = Math.floor(rnd() * img.w);
    const y = Math.floor(rnd() * img.h);
    const amount = 0.25 + rnd() * 0.5;
    addPixel(img, x, y, [255, 226, 168], amount);
    addPixel(img, x + 1, y, [255, 226, 168], amount * 0.4);
  }
}

/* ------------------------------ 变体 ------------------------------ */

interface Variant {
  key: string;
  name: string;
  /** 是否需要在合成阶段先画长投影。 */
  longShadows: boolean;
  apply: (scene: TownScene) => Img;
}

const VARIANTS: Variant[] = [
  {
    key: "A",
    name: "星露谷基线 · 不做后处理",
    longShadows: false,
    apply: (scene) => scene.img,
  },
  {
    key: "B",
    name: "白日光影 · 分级 + 窗口透光 + 纵深雾",
    longShadows: false,
    apply: (scene) => {
      const img = cloneImage(scene.img);
      gradeSunlit(img);
      depthFog(img, [206, 220, 235], 0.42);
      glow(img, scene.lights, 0.55);
      waterSpecular(img, [255, 236, 178], 0.7);
      vignette(img, 0.32);
      return img;
    },
  },
  {
    key: "C",
    name: "黄昏移轴 · 长投影 + 上下景深",
    longShadows: true,
    apply: (scene) => {
      const img = cloneImage(scene.img);
      gradeSunset(img);
      glow(img, scene.lights, 0.5);
      dust(img, 71, 60);
      tiltShift(img, 108, 18, 1);
      vignette(img, 0.58);
      return img;
    },
  },
];

function cloneImage(src: Img): Img {
  return { w: src.w, h: src.h, d: new Uint8ClampedArray(src.d) };
}

/* ------------------------------ 装配 ------------------------------ */

const canvasEl = document.querySelector<HTMLCanvasElement>("#proto");
const switcherEl = document.querySelector<HTMLDivElement>("#switcher");
if (!canvasEl || !switcherEl) throw new Error("原型页面缺元素");
const canvas: HTMLCanvasElement = canvasEl;
const switcher: HTMLDivElement = switcherEl;

canvas.width = LOGICAL_W;
canvas.height = LOGICAL_H;

const ctx = canvas.getContext("2d");
if (!ctx) throw new Error("浏览器不支持 2D 画布");

/** 按窗口大小取整数放大倍数，保证像素边缘锐利。 */
function fitCanvas(): void {
  const scale = Math.max(1, Math.min(4, Math.floor(window.innerWidth / LOGICAL_W), Math.floor(window.innerHeight / LOGICAL_H)));
  canvas.style.width = `${LOGICAL_W * scale}px`;
  canvas.style.height = `${LOGICAL_H * scale}px`;
}

async function main(): Promise<void> {
  const sprites = new Map<string, Img>();
  const [tree1, tree2, bush, clump1, clump3, stone] = await Promise.all([
    loadSprite(tree1Url),
    loadSprite(tree2Url),
    loadSprite(bushUrl),
    loadSprite(clump1Url),
    loadSprite(clump3Url),
    loadSprite(stoneUrl),
  ]);
  sprites.set("tree-01", tree1);
  sprites.set("tree-02", tree2);
  sprites.set("bush-01", bush);
  sprites.set("clump-01", clump1);
  sprites.set("clump-03", clump3);
  sprites.set("stone-01", stone);

  const scenes = new Map<string, TownScene>();
  const sceneFor = (longShadows: boolean): TownScene => {
    const cached = scenes.get(String(longShadows));
    if (cached) return cached;
    const built = composeTown(sprites, longShadows);
    scenes.set(String(longShadows), built);
    return built;
  };

  let current = 0;

  const render = (): void => {
    const variant = VARIANTS[current];
    const started = performance.now();
    const img = variant.apply(sceneFor(variant.longShadows));
    const imageData = new ImageData(new Uint8ClampedArray(img.d), img.w, img.h);
    ctx?.putImageData(imageData, 0, 0);
    const elapsed = Math.round(performance.now() - started);
    switcher.textContent = `‹ ${variant.key} ${variant.name} ›   后处理 ${elapsed}ms   ←/→ 切换`;
    history.replaceState(null, "", `?variant=${variant.key}`);
  };

  const select = (index: number): void => {
    current = (index + VARIANTS.length) % VARIANTS.length;
    render();
  };

  const fromUrl = new URLSearchParams(location.search).get("variant");
  const initialIndex = VARIANTS.findIndex((v) => v.key === fromUrl);
  current = initialIndex >= 0 ? initialIndex : 0;

  switcher.addEventListener("click", (event) => {
    const rect = switcher.getBoundingClientRect();
    select(event.clientX - rect.left < rect.width / 2 ? current - 1 : current + 1);
  });

  window.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
    if (event.key === "ArrowLeft") select(current - 1);
    if (event.key === "ArrowRight") select(current + 1);
  });

  fitCanvas();
  window.addEventListener("resize", fitCanvas);
  render();
}

main().catch((error: unknown) => {
  console.error(error);
});
