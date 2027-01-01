import { isPhotoStyle } from "../lib/tiered-hooks";
import { starletBreaks, starletSample } from "../lib/starlet";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  animations,
  basicMotions,
  artSchema,
  hookFace,
  initialArt,
  title,
  type Pen,
} from "../lib/reel-art";
import { templateNames, usesPhoto, isTemplate } from "../lib/hook-templates";
test("hook fonts survive project saves and stay independent of captions", () => {
  for (const animation of animations) {
    const art = artSchema.parse({
      ...initialArt,
      animation,
      customFont: true,
      hookFont: "Anton 400",
    });
    assert.equal(hookFace(art, "Figtree 600"), "Anton 400");
    assert.equal(hookFace(art, "Barlow 700"), "Anton 400");
    assert.equal(
      hookFace({ ...art, customFont: false }, "Anton 400"),
      "Barlow 700",
    );
    assert.equal(
      hookFace({ ...art, hookFont: undefined }, "Figtree 600"),
      "Figtree 600",
    );
  }
});

test("saved edits accept every template and all original transitions", () => {
  assert.equal(templateNames.length, 49);
  assert.equal(basicMotions.length, 15);
  assert.equal(new Set(animations).size, 64);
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
  for (const animation of templateNames)
    for (const hookLayout of [
      undefined,
      { top: { x: 0, y: -0.04 }, bottom: { x: 0.02, y: 0.05 } },
    ]) {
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
        { ...initialArt, animation, hookLayout },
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

test("photo hooks stay together and preserve empty slots, timing and crop", () => {
  assert.deepEqual(templateNames.slice(10, 18), [
    "Double Take",
    "Twin Frame",
    "Afterglow",
    "Daylight",
    "Cutaway",
    "Reverie",
    "Still Life",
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

import { traceCrown } from "../lib/depth-hooks";
test("Flash Five adds one photo at a time and clears all five", () => {
  assert.deepEqual(templateNames.slice(0, 3), [
    "Masthead",
    "Cover Cut",
    "Flash Five",
  ]);
  const photos = Array.from(
    { length: 5 },
    (_, i) => ({ width: 200 + i, height: 300 }) as HTMLCanvasElement,
  );
  const drawn: HTMLCanvasElement[] = [];
  const ctx = new Proxy(
    {
      drawImage(img: HTMLCanvasElement) {
        drawn.push(img);
      },
    },
    {
      get(target, key) {
        return Reflect.get(target, key) ?? (() => {});
      },
    },
  ) as unknown as Pen;
  for (const [i, t] of [0, 0.4, 0.68, 0.95, 1.22, 1.5, 3].entries()) {
    drawn.length = 0;
    title(
      ctx,
      1080,
      1920,
      "Barlow 700",
      { ...initialArt, animation: "Flash Five" },
      "",
      t,
      0.28,
      0,
      photos,
    );
    assert.deepEqual(drawn, photos.slice(0, i === 6 ? 0 : i));
  }
});
test("the depth mask follows a moving crown and clips both mastheads", () => {
  for (const x of [90, 145]) {
    const data = new Uint8ClampedArray(240 * 400 * 4);
    for (let y = 0; y < 400; y++)
      for (let a = 0; a < 240; a++)
        if (((a - x) / 53) ** 2 + ((y - 160) / 71) ** 2 > 1)
          data.fill(255, (y * 240 + a) * 4, (y * 240 + a) * 4 + 3);
    const points = traceCrown(data, 240, 400, {
      x: x / 240,
      y: 0.4,
      size: 80 / 240,
    });
    assert.ok(Math.abs(points[40][1] * 400 - 89) < 3);
    assert.ok(Math.abs(points[0][0] * 240 - (x - 53)) < 3);
    for (const animation of ["Masthead", "Cover Cut"] as const) {
      let clipped = false;
      const ctx = new Proxy(
        {
          clip(mode: string) {
            clipped = mode === "evenodd";
          },
          measureText() {
            return { width: 120 };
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
        1080,
        1920,
        "Barlow 700",
        { ...initialArt, animation },
        "Your ideas stand out",
        1.6,
        0.28,
        0,
        [],
        { crown: { points, top: 0.22, chin: 0.5 } },
      );
      assert.ok(clipped);
    }
  }
});

import { motionName } from "../lib/tiered-hooks";
test("editorial slots 22–27 stagger the title across two heights without decoration", () => {
  const slots = templateNames.slice(21, 27);
  assert.deepEqual(slots.map(motionName), [
    "Folio",
    "High Rise",
    "Crossfade",
    "Sonnet",
    "Offbeat",
    "Verso",
  ]);
  const positions = new Set<string>();
  for (const animation of slots) {
    const lines: string[] = [];
    const coords: number[][] = [];
    let x = 0,
      y = 0;
    const stack: number[][] = [];
    const ctx = new Proxy(
      {
        save() {
          stack.push([x, y]);
        },
        restore() {
          [x, y] = stack.pop()!;
        },
        translate(dx: number, dy: number) {
          x += dx;
          y += dy;
        },
        measureText(text: string) {
          return {
            width: text.length * 120,
            actualBoundingBoxAscent: 180,
            actualBoundingBoxDescent: 22,
          };
        },
        fillText(value: string) {
          lines.push(value.toLowerCase());
          coords.push([x, y]);
        },
        stroke() {
          assert.fail("Unexpected rule");
        },
        fillRect() {
          assert.fail("Unexpected plate");
        },
      },
      {
        get(target, key) {
          return Reflect.get(target, key) ?? (() => {});
        },
      },
    ) as unknown as Pen;
    function paint(time: number, text: string) {
      lines.length = 0;
      coords.length = 0;
      title(
        ctx,
        1080,
        1920,
        "Barlow 700",
        { ...initialArt, animation },
        text,
        time,
        0.28,
      );
    }
    paint(0.08, "your ideas stand out");
    assert.equal(lines.length, 1);
    paint(1.5, "your ideas stand out");
    assert.equal(lines.join(" "), "your ideas stand out");
    assert.ok(coords.some((v) => v[1] < 600) && coords.some((v) => v[1] > 900));
    positions.add(JSON.stringify(coords));
    const long =
      "how i finally stopped overthinking every single thing i post on instagram";
    paint(1.5, long);
    assert.equal(lines.join(" "), long);
  }
  assert.equal(positions.size, 6);
});

test("low portrait pairs keep all title ink above the photos", () => {
  for (const animation of [
    "Twin Frame",
    "Afterglow",
    "Daylight",
    "Cutaway",
    "Reverie",
  ] as const) {
    const boxes: number[][] = [],
      words: string[] = [];
    let y = 0,
      scale = 1;
    const stack: number[][] = [];
    const ctx = new Proxy(
      {
        save() {
          stack.push([y, scale]);
        },
        restore() {
          [y, scale] = stack.pop()!;
        },
        translate(_: number, dy: number) {
          y += dy * scale;
        },
        scale(_: number, sy: number) {
          scale *= sy;
        },
        measureText(s: string) {
          return {
            width: 120 * s.length,
            actualBoundingBoxAscent: 170,
            actualBoundingBoxDescent: 32,
          };
        },
        fillText(s: string, _: number, dy: number) {
          assert.ok(y + scale * (dy + 32) < 495);
          words.push(s.toLowerCase());
        },
        drawImage(_: unknown, ...v: number[]) {
          boxes.push(v.slice(4));
        },
      },
      {
        get(target, key) {
          return Reflect.get(target, key) ?? (() => {});
        },
      },
    ) as unknown as Pen;
    const img = { width: 300, height: 450 } as HTMLCanvasElement;
    title(
      ctx,
      1080,
      1920,
      "Barlow 700",
      { ...initialArt, animation },
      starletSample,
      1.6,
      0.28,
      0,
      [img, img, img, img],
    );
    assert.equal(words.join(" "), starletSample.toLowerCase());
    if (animation !== "Twin Frame" && animation !== "Afterglow") {
      assert.equal(boxes.length, 4);
      assert.ok(
        boxes.every(
          ([x, top, w, h], i) =>
            top > 950 && top + h < 1920 && (i % 2 ? x > 720 : x + w < 350),
        ),
      );
      for (const i of [0, 1])
        assert.ok(boxes[i][1] + boxes[i][3] < boxes[i + 2][1]);
      continue;
    }
    assert.equal(boxes.length, 2);
    assert.ok(boxes.every(([, top]) => top > 1050));
    assert.ok(boxes[0][0] + boxes[0][2] < 350 && boxes[1][0] > 720);
    assert.equal(boxes[0][1] === boxes[1][1], animation === "Twin Frame");
  }
});

test("editorial replacements leave the face clear and paint only type", () => {
  const names = [
    "Photo fan",
    "Split cover",
    "Marker swipe",
    "Iris cover",
    "Margin notes",
    "Focus pull",
    "Film strip",
    "Staircase",
    "Pen loop",
    "Soft focus",
    "New classic",
    "Step cut",
  ] as const;
  const decoration = () => assert.fail("Unexpected ornament or repeated photo");
  assert.equal(new Set(names.map(motionName)).size, 12);
  for (const animation of names) {
    assert.notEqual(motionName(animation), animation);
    let y = 0,
      k = 1;
    const stack: number[][] = [];
    const lines: string[] = [];
    const ctx = new Proxy(
      {
        save() {
          stack.push([y, k]);
        },
        restore() {
          [y, k] = stack.pop()!;
        },
        translate(_: number, dy: number) {
          y += dy * k;
        },
        scale(_: number, sy: number) {
          k *= sy;
        },
        measureText(s: string) {
          return {
            width: 120 * s.length,
            actualBoundingBoxAscent: 170,
            actualBoundingBoxDescent: 30,
          };
        },
        fillText(s: string, _: number, dy: number) {
          const top = y + (dy - 170) * k,
            bottom = y + (dy + 30) * k;
          assert.ok(
            bottom <= 490 || top >= 1200,
            animation + " " + top + " " + bottom,
          );
          lines.push(s.toLowerCase());
        },
        fillRect: decoration,
        drawImage: decoration,
        stroke: decoration,
        fill: decoration,
      },
      {
        get(target, key) {
          return Reflect.get(target, key) ?? (() => {});
        },
      },
    ) as unknown as Pen;
    title(
      ctx,
      1080,
      1920,
      "Barlow 700",
      { ...initialArt, animation },
      starletSample,
      1.6,
      0.28,
      0,
      [],
      { chin: 0.6 },
    );
    assert.equal(lines.join(" "), starletSample.toLowerCase());
  }
});

test("explicit single fonts reach every hook, including the default Barlow face", () => {
  for (const animation of animations) {
    const seen = new Set<string>();
    const ctx = new Proxy(
      {
        font: "",
        getTransform() {
          return { a: 1 };
        },
        createLinearGradient() {
          return { addColorStop() {} };
        },
        createRadialGradient() {
          return { addColorStop() {} };
        },
        measureText() {
          return {
            width: 100,
            actualBoundingBoxAscent: 50,
            actualBoundingBoxDescent: 10,
            actualBoundingBoxLeft: 50,
            actualBoundingBoxRight: 50,
          };
        },
        fillText() {
          seen.add(this.font.split('"')[1]);
        },
      },
      {
        get(target, key) {
          return Reflect.get(target, key) ?? (() => {});
        },
      },
    ) as unknown as Pen;
    for (const face of ["Anton 400", "Playfair Display 700", "Barlow 700"]) {
      seen.clear();
      title(
        ctx,
        720,
        1280,
        face,
        { ...initialArt, animation, customFont: true },
        "your ideas stand out",
        1.6,
        0.28,
      );
      assert.deepEqual([...seen], ["Studio " + face], animation + " " + face);
    }
  }
});

test("Type Lift Photos keeps the Type Lift lettering and reveals four lower prints", () => {
  const text: string[] = [],
    photos: number[][] = [];
  const ctx = new Proxy(
    {
      font: "",
      measureText() {
        return { width: 100 };
      },
      fillText(t: string) {
        text.push(t + " " + this.font);
      },
      drawImage(_: unknown, ...args: number[]) {
        photos.push(args.slice(4));
      },
    },
    {
      get(target, key) {
        return Reflect.get(target, key) ?? (() => {});
      },
    },
  ) as unknown as Pen;
  const img = { width: 300, height: 400 } as HTMLCanvasElement;
  function paint(animation: "Paper portrait" | "Type lift", time: number) {
    photos.length = 0;
    text.length = 0;
    title(
      ctx,
      1080,
      1920,
      "Barlow 700",
      { ...initialArt, animation },
      "your ideas stand out",
      time,
      0.28,
      0,
      [img, img, img, img],
    );
    return [...text];
  }
  paint("Paper portrait", 0.55);
  assert.equal(photos.length, 1);
  const original = paint("Type lift", 1.6);
  assert.equal(photos.length, 0);
  assert.deepEqual(paint("Paper portrait", 1.6), original);
  assert.equal(photos.length, 4);
  assert.ok(
    photos.every(
      ([x, y, w, h], i) =>
        y > 1000 && y + h < 1700 && (i % 2 ? x > 720 : x + w < 350),
    ),
  );
});

test("Cover Cut holds its title inside the side margins and clears the chin", () => {
  const ink: { value: string; x: number; y: number; width: number }[] = [];
  let x = 0,
    y = 0,
    scale = 1;
  const stack: number[][] = [];
  const ctx = new Proxy(
    {
      save() {
        stack.push([x, y, scale]);
      },
      restore() {
        [x, y, scale] = stack.pop()!;
      },
      translate(dx: number, dy: number) {
        x += dx * scale;
        y += dy * scale;
      },
      scale(s: number) {
        scale *= s;
      },
      measureText(value: string) {
        return {
          width: value.length * 155,
          actualBoundingBoxAscent: 160,
          actualBoundingBoxDescent: 20,
        };
      },
      fillText(value: string) {
        ink.push({ value, x, y, width: scale * value.length * 155 });
      },
    },
    {
      get(target, key) {
        return Reflect.get(target, key) ?? (() => {});
      },
    },
  ) as unknown as Pen;
  for (const t of [0.18, 1.8]) {
    ink.length = 0;
    title(
      ctx,
      1080,
      1920,
      "Barlow 700",
      { ...initialArt, animation: "Cover Cut" },
      starletSample,
      t,
      0.28,
      0,
      [],
      {
        crown: {
          points: [
            [0.2, 0.5],
            [0.5, 0.25],
            [0.8, 0.5],
          ],
          top: 0.25,
          chin: 0.58,
        },
      },
    );
    assert.ok(ink.every((row) => row.x >= 140 && row.x + row.width <= 940));
    assert.ok(ink.some((row) => row.value === "FILM"));
    assert.equal(
      ink.some((row) => row.value === "my talking videos" && row.y > 1150),
      t > 0.45,
    );
  }
});

import { smoothCrown } from "../lib/depth-hooks";
test("hair mask follows movement, suppresses isolated jumps and resets on seek", () => {
  const old = Array.from({ length: 81 }, (_, i) => [i / 100, 0.3]);
  const moved = old.map(([x, y]) => [x + 0.042, y + 0.012]);
  moved[40][1] += 0.038;
  const result = smoothCrown(moved, old, 1 / 30);
  assert.ok(Math.abs(result[38][0] - moved[38][0]) < 0.00001);
  assert.ok(Math.abs(result[38][1] - moved[38][1]) < 0.00001);
  assert.ok(result[40][1] < 0.334);
  assert.deepEqual(smoothCrown(moved, old, -1), moved);
});

test("browsing restores native hook fonts while an explicit selection stays available", () => {
  const trio = Object.keys(trios).find((key) => key.includes("Gochi Hand"))!;
  for (const animation of [
    "Masthead",
    "Cover Cut",
    "Bias cut",
    "Grid shift",
    "Headline pop",
  ] as const) {
    const paints: string[] = [];
    const c = new Proxy(
      {
        font: "",
        measureText() {
          return { width: 130 };
        },
        fillText() {
          paints.push(this.font);
        },
      },
      {
        get(target, key) {
          return Reflect.get(target, key) ?? (() => {});
        },
      },
    ) as unknown as Pen;
    function render(face: string, customFont: boolean) {
      paints.length = 0;
      title(
        c,
        1080,
        1920,
        face,
        { ...initialArt, animation, customFont },
        "Here’s how I film my talking videos",
        1.9,
        0.28,
      );
      return [...paints];
    }
    const native = render("Barlow 700", false);
    assert.ok(native.length > 0);
    assert.deepEqual(render(trio, false), native);
    assert.ok(
      render(trio, true).some((font) => font.includes("Gochi Hand")),
      animation,
    );
  }
});

test("Typewriter lines retain individual positions and move together after saving", () => {
  function render(top: number, bottom: number) {
    const art = artSchema.parse({
      ...initialArt,
      animation: "Typewriter",
      hookLayout: { top: { x: 0, y: top }, bottom: { x: 0, y: bottom } },
    });
    let y = 0;
    const stack: number[] = [],
      rows: number[] = [];
    const ctx = new Proxy(
      {
        save() {
          stack.push(y);
        },
        restore() {
          y = stack.pop()!;
        },
        translate(_: number, d: number) {
          y += d;
        },
        measureText(t: string) {
          return { width: t.length * 40 };
        },
        fillText(t: string, _: number, v: number) {
          if (t) rows.push(Math.round(y + v));
        },
      },
      {
        get(target, key) {
          return Reflect.get(target, key) ?? (() => {});
        },
      },
    ) as unknown as Pen;
    title(ctx, 720, 1280, "Barlow 700", art, "your ideas stand out", 2, 0.28);
    return rows;
  }
  const rows = render(0, 0);
  assert.equal(rows.length, 2);
  assert.deepEqual(render(0, 0.125), [rows[0], rows[1] + 160]);
  assert.deepEqual(render(-0.125, 0), [rows[0] - 160, rows[1]]);
  assert.deepEqual(
    render(0.125, 0.125),
    rows.map((y) => y + 160),
  );
});

import {openings} from "../lib/openings";
import {placements as openingBoxes} from "../lib/tiered-hooks";
test("approved openings retain their photo counts and stay below the titles",()=>{
 assert.deepEqual(templateNames.slice(3,10),Object.keys(openings));
 const names=Object.keys(openings) as (keyof typeof openings)[];
 assert.deepEqual(names.map(n=>openingBoxes[n].length),[2,3,4,3,2,4,3]);
 for(const animation of names){
 let photos=0;
 const pen=new Proxy({measureText(){return {width:300}},drawImage(){photos++}},{get(a,k){return Reflect.get(a,k)??(()=>{})}}) as unknown as Pen;
 const files=openingBoxes[animation].map(()=>({width:200,height:300}) as HTMLCanvasElement);
 const draw=(t:number)=>title(pen,1080,1920,"Barlow 700",{...initialArt,animation,hookLayout:{images:[{x:.01,y:.02}]}},"How I film my reels",t,.28,0,files,{span:3});
 draw(.4);assert.equal(photos,0);draw(.64);assert.equal(photos,1);photos=0;draw(2);assert.equal(photos,files.length);photos=0;draw(3);assert.equal(photos,0);
 for(const [x,y,w,h] of openingBoxes[animation])assert.ok(x>=0&&y>960&&x+w<=1080&&y+h<=1920)
 }
})