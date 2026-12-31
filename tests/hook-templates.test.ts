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

import { trios, canvasTypeface } from "../lib/typefaces";
test("all hook motions use the selected three faces and preserve every word", () => {
  const preset = Object.keys(trios)[0] as keyof typeof trios;
  for (const animation of animations) {
    for (const text of ["Create", "Start now", "Make your ideas stand out"]) {
      const fonts = new Set<string>();
      const words: string[] = [];
      const ctx = new Proxy(
        {
          font: "",
          measureText() {
            return { width: 100 };
          },
          fillText(t: string) {
            if (t) {
              fonts.add(this.font.split('"')[1]);
              words.push(t.toLowerCase());
            }
          },
        },
        {
          get(target, key) {
            return Reflect.get(target, key) ?? (() => {});
          },
        },
      ) as unknown as Pen;
      for (const time of [0.27, 0.49, 0.66, 0.74, 0.88, 1.4]) {
        words.length = 0;
        title(
          ctx,
          720,
          1280,
          preset,
          { ...initialArt, animation },
          text,
          time,
          0.28,
          0,
          [{ width: 360, height: 640 } as HTMLCanvasElement],
        );
      }
      assert.deepEqual(
        words.join(" ").split(" ").sort(),
        text.toLowerCase().split(" ").sort(),
        animation,
      );
      assert.deepEqual(
        fonts,
        new Set([
          ...trios[preset].map(
            (face) => canvasTypeface(face, 40, "").split('"')[1],
          ),
          ...(animation === "Starlet"
            ? [
                "Studio League Gothic 400",
                ...(text.includes(" ") ? ["Studio Damion 400"] : []),
              ]
            : []),
        ]),
        animation + " " + text,
      );
    }
  }
});

test("Starlet settles into the original script, capitals and accent with or without a trio", () => {
  for (const preset of [
    "Barlow 700",
    "Trio 171 · Barlow Semi Condensed / Newsreader / IBM Plex Mono",
  ]) {
    const runs: Record<string, string> = {};
    const ctx = new Proxy(
      {
        font: "",
        measureText() {
          return { width: 100 };
        },
        fillText(text: string) {
          runs[text] = this.font.split('"')[1];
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
      preset,
      { ...initialArt, animation: "Starlet" },
      "your ideas stand out",
      1.4,
      0.28,
    );
    assert.deepEqual(runs, {
      "your ideas": "Studio Damion 400",
      STAND: "Studio League Gothic 400",
      out:
        preset === "Barlow 700"
          ? "Studio Instrument Serif 400 italic"
          : canvasTypeface(preset, 40, "", 1).split('"')[1],
    });
  }
});
