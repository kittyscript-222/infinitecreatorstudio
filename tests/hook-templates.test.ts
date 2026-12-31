import { test } from "node:test";
import assert from "node:assert/strict";
import {
  animations,
  basicMotions,
  artSchema,
  initialArt,
  title,
  type Pen,
} from "../lib/reel-art";
import { templateNames, usesPhoto, isTemplate } from "../lib/hook-templates";
test("saved edits accept every template and all original transitions", () => {
  assert.equal(templateNames.length, 29);
  assert.equal(basicMotions.length, 15);
  assert.equal(new Set(animations).size, 44);
  for (const animation of animations) {
    assert.equal(
      artSchema.parse({ ...initialArt, animation }).animation,
      animation,
    );
    assert.equal(
      isTemplate(animation),
      templateNames.some((name) => name === animation),
    );
  }
});
test("each template paints the complete hook and restores the canvas", () => {
  for (const animation of templateNames) {
    let depth = 0,
      photos = 0;
    const words: string[] = [];
    const ctx = new Proxy(
      {
        save() {
          depth++;
        },
        restore() {
          depth--;
        },
        measureText() {
          return { width: 100 };
        },
        drawImage() {
          photos++;
        },
        fillText(t: string) {
          words.push(t.toLowerCase());
        },
      },
      {
        get(target, key) {
          return Reflect.get(target, key) ?? (() => {});
        },
      },
    ) as unknown as Pen;
    title(
      ctx,
      720,
      1280,
      "Barlow 700",
      { ...initialArt, animation },
      "Your ideas stand out",
      1.4,
      0.28,
      0,
      [{ width: 360, height: 640 } as HTMLCanvasElement],
    );
    assert.equal(depth, 0, animation);
    assert.equal(photos > 0, usesPhoto(animation), animation);
    assert.deepEqual(
      words.join(" ").split(" ").sort(),
      ["ideas", "out", "stand", "your"],
      animation,
    );
  }
});
