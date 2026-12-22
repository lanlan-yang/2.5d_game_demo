import { describe, expect, it } from "vitest";
import { BACKGROUND_COLOR, createPixelScene } from "../src/scene";

describe("pixel scene composition", () => {
  it("renders a 320x180 logical stage with a non-empty placeholder sprite", () => {
    const scene = createPixelScene();
    scene.render();

    expect(scene.stage.aw).toBe(320);
    expect(scene.stage.ah).toBe(180);

    let spritePixels = 0;
    for (const color of scene.stage.buf32) {
      if (color !== BACKGROUND_COLOR) spritePixels++;
    }
    expect(spritePixels).toBeGreaterThan(0);
  });
});
