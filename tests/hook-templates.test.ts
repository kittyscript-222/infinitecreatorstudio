import { isPhotoStyle } from "../lib/tiered-hooks";
import { starletBreaks, starletSample } from "../lib/starlet";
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
  assert.equal(templateNames.length, 34);
  assert.equal(basicMotions.length, 15);
  assert.equal(new Set(animations).size, 49);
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
        getTransform() {
          return { a: 1 };
        },
        createLinearGradient() {
          return { addColorStop() {} };
        },
        createRadialGradient() {
          return { addColorStop() {} };
        },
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
    assert.equal(
      photos > 0,
      usesPhoto(animation) || isPhotoStyle(animation),
      animation,
    );
    assert.deepEqual(
      words.join(" ").split(" ").sort(),
      ["ideas", "out", "stand", "your"],
      animation,
    );
  }
});

import { trios, canvasTypeface } from "../lib/typefaces";
test("customizable hook motions use the selected three faces and preserve every word", () => {
  const preset = Object.keys(trios)[0] as keyof typeof trios;
  for (const animation of animations) {
    if (animation === "Starlet") continue;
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
        ]),
        animation + " " + text,
      );
    }
  }
});

test("Starlet uses the archived Golden Script layout and staggered rows", () => {
  assert.deepEqual(starletBreaks(starletSample.split(" ")), [0, 1, 3, 4, 6]);
  assert.deepEqual(starletBreaks(["30", "days"]), [0]);
  const runs: string[] = [];
  const gradient = () => ({ addColorStop() {} });
  const ctx = new Proxy(
    {
      font: "",
      getTransform() {
        return { a: 1 };
      },
      createLinearGradient: gradient,
      createRadialGradient: gradient,
      measureText() {
        return {
          width: 100,
          actualBoundingBoxLeft: 50,
          actualBoundingBoxRight: 50,
          actualBoundingBoxAscent: 70,
          actualBoundingBoxDescent: 10,
        };
      },
      fillText(text: string) {
        runs.push(text + " " + this.font.split(",")[0]);
      },
    },
    {
      get(target, key) {
        return Reflect.get(target, key) ?? (() => {});
      },
    },
  ) as unknown as Pen;
  const paint = (t: number) =>
    title(
      ctx,
      720,
      1280,
      Object.keys(trios)[0],
      { ...initialArt, animation: "Starlet" },
      starletSample,
      t,
      0.28,
    );
  paint(0.2);
  assert.deepEqual(runs, ["Here’s 400 164px ReelScript"]);
  runs.length = 0;
  paint(1.7);
  assert.deepEqual(runs, [
    "Here’s 400 164px ReelScript",
    "HOW I 400 315px ReelDisplay",
    "FILM 400 315px ReelDisplay",
    "TALKING 400 315px ReelDisplay",
    "my 400 164px ReelScript",
    "videos 400 212px ReelDisplay",
  ]);
});

test("both new portrait hooks reveal the upper title before the middle tier", () => {
  for (const animation of ["Silk & Ink", "Front Page"] as const) {
    const positions: number[] = [];
    const ctx = new Proxy(
      {
        translate(_x: number, y: number) {
          positions.push(y);
        },
        measureText() {
          return { width: 300 };
        },
      },
      {
        get(target, key) {
          return Reflect.get(target, key) ?? (() => {});
        },
      },
    ) as unknown as Pen;
    const paint = (t: number) =>
      title(
        ctx,
        1080,
        1920,
        "Barlow 700",
        { ...initialArt, animation },
        "Your ideas stand out",
        t,
        0.28,
      );
    paint(0.42);
    assert.ok(positions.includes(303));
    assert.ok(!positions.some((y) => y > 900));
    positions.length = 0;
    paint(1.45);
    assert.ok(positions.some((y) => y > 950 && y < 1350));
  }
});

test("editorial hooks preserve phrasing and animate the type without decorative plates", () => {
  for (const animation of ["Silk & Ink", "Front Page"] as const) {
    const lines: string[] = [];
    const ctx = new Proxy(
      {
        measureText() {
          return {
            width: 440,
            actualBoundingBoxLeft: 4,
            actualBoundingBoxRight: 440,
            actualBoundingBoxAscent: 151,
            actualBoundingBoxDescent: 25,
          };
        },
        fillText(s: string) {
          lines.push(s.toLowerCase());
        },
        fillRect() {
          assert.fail("Unexpected title plate");
        },
        scale(x: number, y: number) {
          assert.equal(x, y);
        },
      },
      {
        get(target, key) {
          return Reflect.get(target, key) ?? (() => {});
        },
      },
    ) as unknown as Pen;
    const paint = (text: string, t: number) =>
      title(
        ctx,
        1080,
        1920,
        "Barlow 700",
        { ...initialArt, animation },
        text,
        t,
        0.28,
      );
    paint(starletSample, 0.4);
    assert.deepEqual(lines, ["here’s how", "i film"]);
    lines.length = 0;
    paint(starletSample, 1.55);
    assert.deepEqual(lines, ["here’s how", "i film", "my talking", "videos"]);
    lines.length = 0;
    paint("How I saved 30 days of work", 1.6);
    assert.ok(lines.some((line) => line.includes("30 days")));
  }
});

test("photo hooks lead the gallery and preserve empty slots, timing and crop", () => {
  assert.deepEqual(templateNames.slice(0, 3), [
    "Still Life",
    "Double Take",
    "Contact Sheet",
  ]);
  const draws: number[][] = [];
  const ctx = new Proxy(
    {
      drawImage(_: unknown, ...coords: number[]) {
        draws.push(coords);
      },
    },
    {
      get(target, key) {
        return Reflect.get(target, key) ?? (() => {});
      },
    },
  ) as unknown as Pen;
  const frames: HTMLCanvasElement[] = [];
  frames[2] = { width: 600, height: 400 } as HTMLCanvasElement;
  const paint = (t: number) =>
    title(
      ctx,
      1080,
      1920,
      "Barlow 700",
      { ...initialArt, animation: "Contact Sheet" },
      "",
      t,
      0.28,
      0,
      frames,
    );
  paint(0.4);
  assert.equal(draws.length, 0);
  paint(1.6);
  paint(3);
  assert.equal(draws.length, 1);
  assert.deepEqual(draws[0].slice(4), [706, 1405, 280, 310]);
  assert.ok(Math.abs(draws[0][2] / draws[0][3] - 280 / 310) < 0.001);
});
