import test from "node:test";
import assert from "node:assert/strict";
import { styles, SceneFrames } from "../lib/storyboard-motion";
import {
  initialArt,
  makeSections,
  artSchema,
  locate,
  paintSection,
} from "../lib/reel-art";
test("All reel effects persist, render at multiple phases and restore the drawing stack", () => {
  const original = globalThis.Path2D;
  Object.assign(globalThis, {
    Path2D: class {
      addPath() {}
      moveTo() {}
      lineTo() {}
      rect() {}
      closePath() {}
      bezierCurveTo() {}
    },
  });
  try {
    const cache = new SceneFrames();
    for (const graphic of styles) {
      const section = { ...makeSections("25,000 views / More", 5)[0], graphic };
      const art = artSchema.parse({ ...initialArt, sections: [section] });
      assert.equal(makeSections("Test", 5, art.sections)[0].graphic, graphic);
      let depth = 0;
      const c = new Proxy(
        {
          save() {
            depth++;
          },
          restore() {
            depth--;
          },
          measureText() {
            return { width: 250 };
          },
          createLinearGradient() {
            return { addColorStop() {} };
          },
        },
        { get: (o, k) => Reflect.get(o, k) ?? (() => {}) },
      ) as unknown as CanvasRenderingContext2D;
      for (const t of [0, 0.48, 0.99]) {
        paintSection(
          c,
          540,
          960,
          "Barlow 700",
          art,
          locate(art.sections, t, 1)[0],
          undefined,
          "lower",
          [],
          undefined,
          c,
          { cache, time: t },
        );
        assert.equal(depth, 0, graphic);
      }
    }
  } finally {
    Object.assign(globalThis, { Path2D: original });
  }
});
