import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";
import { chromium, type Browser, type Page } from "playwright-core";

let server: ViteDevServer;
let browser: Browser;
let page: Page;
const pageErrors: string[] = [];

/** 优先使用本机已安装的 Chrome，其次 Edge；都不存在时交给 playwright 默认查找。 */
async function launchHeadlessBrowser(): Promise<Browser> {
  let lastError: unknown;
  for (const channel of ["chrome", "msedge"]) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch (error) {
      lastError = error;
    }
  }
  try {
    return await chromium.launch({ headless: true });
  } catch {
    throw lastError instanceof Error ? lastError : new Error("找不到可用的无头浏览器");
  }
}

beforeAll(async () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  server = await createServer({
    root,
    logLevel: "silent",
    server: { host: "127.0.0.1", port: 0, strictPort: false },
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === "string") throw new Error("Vite 开发服务器没有可用端口");
  const url = `http://127.0.0.1:${address.port}/`;

  browser = await launchHeadlessBrowser();
  page = await browser.newPage({ viewport: { width: 1400, height: 820 } });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") pageErrors.push(message.text());
  });
  await page.goto(url, { waitUntil: "load" });
  await page.waitForSelector("#scene[data-scene-ready='true']", { timeout: 20000 });
}, 60000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

describe("page snapshot", () => {
  it("shows a non-empty 320x180 logical canvas at 4x display size with expected main colors", async () => {
    const snapshot = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>("#scene");
      if (!canvas) throw new Error("找不到 #scene 画布");
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("画布没有 2D 上下文");
      const rect = canvas.getBoundingClientRect();
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set<number>();
      let opaque = 0;
      let blue = 0;
      let green = 0;
      let brown = 0;
      let bright = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const a = data[i + 3];
        if (a === 0) continue;
        opaque++;
        colors.add((r << 16) | (g << 8) | b);
        if (b > 150 && b >= g && g >= r && b - r > 20) {
          blue++;
        } else if (g > r + 15 && g > b + 15) {
          green++;
        } else if (r > g && g > b && r > 70) {
          brown++;
        }
        if (r > 220 && g > 200 && b > 150) bright++;
      }
      return {
        width: canvas.width,
        height: canvas.height,
        cssWidth: canvas.style.width,
        cssHeight: canvas.style.height,
        rectWidth: rect.width,
        rectHeight: rect.height,
        opaque,
        colorCount: colors.size,
        blue,
        green,
        brown,
        bright,
      };
    });

    expect(snapshot.width).toBe(320);
    expect(snapshot.height).toBe(180);
    expect(snapshot.cssWidth).toBe("1280px");
    expect(snapshot.cssHeight).toBe("720px");
    expect(snapshot.rectWidth).toBe(1280);
    expect(snapshot.rectHeight).toBe(720);
    expect(snapshot.opaque).toBe(320 * 180);
    expect(snapshot.colorCount).toBeGreaterThan(50);
    expect(snapshot.blue).toBeGreaterThan(5000);
    expect(snapshot.green).toBeGreaterThan(10000);
    expect(snapshot.brown).toBeGreaterThan(300);
    expect(snapshot.bright).toBeGreaterThan(100);
    expect(pageErrors).toEqual([]);
  });

  it("keeps the stream flowing between the two water frames", async () => {
    // 只读溪水内部一块没有植被遮挡的窗口：x 150..190、y 80..110。
    const readWaterWindow = async (): Promise<number[]> =>
      page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>("#scene");
        if (!canvas) throw new Error("找不到 #scene 画布");
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("画布没有 2D 上下文");
        return Array.from(ctx.getImageData(150, 80, 41, 31).data);
      });

    const before = await readWaterWindow();
    let maxChanged = 0;
    // 溪水约每 333ms 在两种帧之间切换；轮询到帧切换发生为止，避免采样恰好落在同一帧。
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline && maxChanged <= 100) {
      await page.waitForTimeout(80);
      const after = await readWaterWindow();
      let changed = 0;
      for (let i = 0; i < before.length; i += 4) {
        if (before[i] !== after[i] || before[i + 1] !== after[i + 1] || before[i + 2] !== after[i + 2]) changed++;
      }
      maxChanged = Math.max(maxChanged, changed);
    }
    expect(maxChanged).toBeGreaterThan(100);
    expect(pageErrors).toEqual([]);
  });
});
