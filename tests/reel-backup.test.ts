import { test } from "node:test";
import assert from "node:assert/strict";
import { packReel, unpackReel } from "../lib/reel-backup";
import { defaults } from "../lib/edit";
import type { ReelProject } from "../lib/reel-project";

function example(): ReelProject {
  return {
    version: 1,
    saved: Date.now(),
    draft: {
      duration: 15,
      lines: ["One", "Two", "Three", "Four", "Five"],
      caption: "Brief: café",
      style: {
        fonts: "Sans",
        palette: ["#ffffff", "#000000", "#121212"],
        alignment: "center",
        size: 72,
      },
    },
    sources: ["first", "last"].map((name) => ({
      file: new File([name], name + ".mp4", { type: "video/mp4" }),
      name,
      duration: 5,
      samples: [],
    })),
    shots: [{ source: 1, start: 0, length: 2, beat: 0 }],
    focus: 50,
    punch: true,
    mp4: false,
    finish: {
      settings: defaults,
      words: [{ word: "Café", start: 0, end: 1, decision: "keep" }],
      music: new File(["audio"], "café.mp3", { type: "audio/mpeg" }),
    },
  };
}
test("backup preserves original clip order, music, script, timing and manual decisions", async () => {
  const input = example();
  const { meta, clips, music } = await unpackReel(packReel(input, true), true);
  assert.deepEqual(await Promise.all(clips.map((f) => f.text())), [
    "first",
    "last",
  ]);
  assert.equal(music?.name, "café.mp3");
  assert.equal(await music?.text(), "audio");
  assert.deepEqual(meta.draft, input.draft);
  assert.deepEqual(meta.words, input.finish.words);
  assert.deepEqual(meta.shots, input.shots);
  assert.deepEqual(meta.settings, input.finish.settings);
});
test("incomplete, oversized, mismatched and appended backups are rejected", async () => {
  const blob = packReel(example(), true);
  await assert.rejects(unpackReel(blob, false));
  for (const file of [
    blob.slice(0, -1),
    new Blob([blob, "x"]),
    new Blob(["ICSREEL1", new Uint8Array(4).fill(255)]),
    new Blob(["bad"]),
  ])
    await assert.rejects(unpackReel(file, true));
});
test("reject unsafe edit settings and out-of-range captions before download", () => {
  const input = example();
  input.finish.words[0].end = 7;
  assert.throws(() => packReel(input, true));
  input.finish.words = [];
  input.finish.settings = { ...defaults, speed: 0 };
  assert.throws(() => packReel(input, true));
});

test("storyboard positions and hook images survive backup and restore", async () => {
  const input = example();
  const image = new File(["test"], "photo.png", { type: "image/png" });
  input.finish.art = {
    hook: "Title",
    animation: "Flash Five",
    color: "Champagne",
    hookPhotos: [null, image],
    sections: [
      {
        duration: 2,
        graphic: "None",
        motion: "Still",
        position: "Top",
        text: "Intro",
        photos: [image],
        textOffset: { x: 0.1, y: 0.3 },
        captionOffset: { x: 0, y: -0.2 },
        photoOffsets: [{ x: -0.2, y: 0.1, scale: 0.4 }],
        hookOffsets: [
          { x: 0, y: 0 },
          { x: 0.02, y: -0.13 },
        ],
      },
    ],
  };
  const { art } = await unpackReel(packReel(input, true), true);
  assert.equal(await art?.hookPhotos?.[1]?.text(), "test");
  assert.deepEqual(
    art?.sections[0].hookOffsets,
    input.finish.art.sections[0].hookOffsets,
  );
  assert.deepEqual(
    art?.sections[0].textOffset,
    input.finish.art.sections[0].textOffset,
  );
  assert.deepEqual(
    art?.sections[0].captionOffset,
    input.finish.art.sections[0].captionOffset,
  );
  assert.deepEqual(
    art?.sections[0].photoOffsets,
    input.finish.art.sections[0].photoOffsets,
  );
});

test("reel backups keep the effect and independent level", async () => {
  const input = example();
  input.finish.settings = {
    ...defaults,
    accents: true,
    effect: "Soft mix",
    effectVolume: 37,
  };
  const { meta } = await unpackReel(packReel(input, true), true);
  assert.deepEqual(meta.settings, input.finish.settings);
});
