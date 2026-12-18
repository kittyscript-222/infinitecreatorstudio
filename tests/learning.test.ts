import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  copyPatterns,
  writingGuidance,
  sourceNote,
  findSources,
} from "../lib/creative-memory";
import { blendReferences, quietShare, reference } from "../lib/style-lab";
import { referencePresets } from "../lib/reel-style";
import { checkpoint } from "../lib/measurements";
import { atMilestone, compareGoals } from "../lib/post-forecast";
import { businessSignal } from "../lib/topic-signals";
import { editorialChecks, reviewGenerated } from "../lib/editorial-checks";
import type { Draft } from "../lib/ai/model";

test("retrieval uses only relevant approved excerpts with one passage per source", () => {
  const sample = sourceNote.parse({
    id: randomUUID(),
    category: "FAQ",
    title: "Workshop terms",
    text: "Workshop fees cover handouts and parking.\n\nTea is served at lunch.",
    enabled: true,
  });
  const other = sourceNote.parse({
    ...sample,
    id: randomUUID(),
    enabled: false,
    text: "Workshop fees and handouts are confidential.",
  });
  const hits = findSources([other, sample], "Workshop fees and parking");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].text, "Workshop fees cover handouts and parking.");
  assert.equal(findSources([sample], "what is the weather").length, 0);
  assert.equal(findSources([sample], "").length, 0);
  assert.equal(
    findSources(
      [sample, sample, sample].map((s) => ({ ...s, id: randomUUID() })),
      "workshop fees",
    ).length,
    2,
  );
  assert.equal(
    sourceNote.safeParse({ ...sample, text: "a".repeat(2401) }).success,
    false,
  );
});
test("writing style learns only repeated, distinct edits within a format and respects overrides", () => {
  const edit = {
    id: "1",
    kind: "reel",
    original: ["Sample", "Step", "Find me here"],
    revised: ["Sample", "Step", "When will you try it?"],
    captionBefore: "A post #private",
    captionAfter: "A post",
  };
  const edits = [edit, { ...edit, id: "2" }, { ...edit, id: "3" }];
  assert.deepEqual(copyPatterns([edit, edit, edit]), []);
  assert.deepEqual(writingGuidance(edits, "carousel"), []);
  const output = writingGuidance(edits, "reel", ["ask"]);
  assert.deepEqual(output, ["Leave hashtags out of the caption."]);
  assert.deepEqual(writingGuidance(edits, "reel", ["ask", "tags"]), []);
  assert.deepEqual(
    writingGuidance(
      [
        ...edits,
        ...[4, 5].map((i) => ({
          ...edit,
          id: String(i),
          captionAfter: "Test #public",
          revised: ["Sample", "Step", "Find it here"],
        })),
      ],
      "reel",
    ),
    [],
  );
});
test("editor checks identify repetition and figures, treating style examples as non-evidence", () => {
  const d = {
    intent: "Grow",
    kind: "reel",
    lines: [
      "Today I will show you",
      "A concrete example",
      "A concrete example",
      "One useful step",
      "Try it tomorrow",
    ],
    topic: "Pricing",
    caption: "Reach increased by 65%.",
    variants: [],
    duration: 30,
  } as unknown as Draft;
  const flags = editorialChecks(d);
  assert.ok(flags.some((f) => f.line === 2 && f.area === "Originality"));
  assert.ok(flags.some((f) => f.line === 5 && f.area === "Evidence"));
  assert.match(
    reviewGenerated(d, { examples: [{ caption: d.caption }] }),
    /unsourced/,
  );
  assert.match(
    reviewGenerated(d, { approvedSources: [{ text: d.caption }] }),
    /repeated/,
  );
  assert.equal(
    reviewGenerated(
      {
        ...d,
        lines: ["Start early", "Make time", "Try", "Edit", "Save"],
        caption: "Book for $20.",
      },
      { offer: { price: 20 } },
    ),
    "",
  );
});
const hour = 3600000;
const now = new Date("2026-01-01T00:00:00Z");
const published = new Date(+now - 34 * 24 * hour);
const reading = (hours: number) => ({
  at: new Date(+published + hours * hour).toISOString(),
  reach: 500,
  likes: 20,
  saves: hours,
  shares: 3,
  comments: 2,
});
test("milestones never invent missing readings or use future or out of window measurements", () => {
  const rows = [
    reading(48),
    reading(39),
    reading(26),
    reading(23),
    reading(720),
  ];
  assert.equal(checkpoint(rows, published, 24, now)?.saves, 26);
  assert.equal(checkpoint(rows, published, 72, now), undefined);
  assert.equal(
    checkpoint(rows, published, 720, new Date(+published + 400 * hour)),
    undefined,
  );
  assert.equal(checkpoint([reading(48)], published, 24, now), undefined);
  const posts = Array.from({ length: 10 }, (_, i) => ({
    id: String(i),
    title: "A workshop on visual storytelling",
    published,
    updatedAt: now,
    ...reading(750),
    history: [reading(i % 2 ? 168 : 170)],
  }));
  assert.equal(atMilestone(posts, 72, now).length, 0);
  const week = atMilestone(posts, 168, now);
  assert.ok(week.every((p) => !p.history.length && p.saves <= 170));
  assert.equal(
    compareGoals(week, ["visual storytelling"], now, true).Saves.count,
    10,
  );
});
test("commercial evidence must come from multiple distinct recent posts on the intended platform", () => {
  const a = {
    ...reading(49),
    title: "Telling stories with camera angles",
    published,
    platform: "Instagram",
    format: "Reel",
    id: "a",
  };
  const b = { ...a, id: "b" };
  const outcome = { a: { leads: 30, bookings: 4, external: 200 } };
  const orders = new Set(["b"]);
  assert.equal(businessSignal([a, a], a, now, outcome, orders).weight, 0);
  assert.equal(
    businessSignal([a, { ...b, platform: "TikTok" }], a, now, outcome, orders)
      .weight,
    0,
  );
  assert.equal(businessSignal([a, b], a, now, outcome, orders).weight, 3);
});
test("reference mix can isolate pacing and light, ignores silent tracks and discards metadata", () => {
  const dark = new Uint8Array([10]),
    bright = new Uint8Array([230]);
  const a = { ...reference([dark, dark, dark]), seconds: 2, opening: 0 };
  const b = {
    ...reference([bright, dark, bright, bright, bright]),
    seconds: 3,
    opening: 2,
  };
  const mix = blendReferences([a, b], 0, 1);
  assert.equal(mix.grade, "cinematic");
  assert.equal(mix.speed, 1.05);
  assert.equal(blendReferences([a, a, b]).grade, "cinematic");
  assert.equal(blendReferences([{ ...b, quiet: 35 }]).preservePauses, true);
  assert.equal(quietShare(new Float32Array(10)), undefined);
  assert.equal(quietShare(new Float32Array([0, 0, 1, 1, 1, 1, 1, 1])), 25);
  assert.deepEqual(
    referencePresets.parse([
      {
        name: "Mix",
        label: "Private",
        settings: { ...mix, words: ["private"] },
      },
    ]),
    [{ name: "Mix", settings: mix }],
  );
});
import { consistentBand, textBand } from "../lib/style-lab";
test("a consistent caption-like strip suggests a placement but sparse patterns stay unclassified", () => {
  const pixels = new Uint8Array(160 * 240);
  assert.equal(textBand(pixels, 160), undefined);
  for (let y = 176; y < 183; y++)
    for (let x = 30; x < 130; x += 5) pixels[y * 160 + x] = 255;
  const b = textBand(pixels, 160);
  assert.equal(b, "lower");
  assert.equal(consistentBand([b, b, undefined, "upper"]), undefined);
  assert.equal(consistentBand([b, b, b, "upper"]), b);
  assert.equal(consistentBand([b, b, b, "upper", "upper", "upper"]), undefined);
});
