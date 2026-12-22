import { describe, expect, it } from "vitest";
import {
  BACKGROUND_COLOR,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  createPixelScene,
} from "../src/scene";

describe("pixel scene composition", () => {
  it("renders a 320x180 logical stage with one ply2d placeholder sprite", () => {
    const scene = createPixelScene();
    scene.render();

    expect(scene.stage.aw).toBe(320);
    expect(scene.stage.ah).toBe(180);
    expect(scene.stage.aw).toBe(LOGICAL_WIDTH);
    expect(scene.stage.ah).toBe(LOGICAL_HEIGHT);

    let spritePixels = 0;
    for (const color of scene.stage.buf32) {
      if (color !== BACKGROUND_COLOR) spritePixels++;
    }
    expect(spritePixels).toBeGreaterThan(0);
    expect(scene.list().map((entity) => entity.id)).toEqual(["placeholder"]);
  });
});
