import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { voiceCampaign, passages } from "../lib/voice-campaign";
import { initial, recover } from "../lib/campaign-plan";
import { packFiles } from "../lib/campaign-pack";
import { classifyStory, storyIdeas } from "../lib/story-vault";
import { opinion, tasteGuidance } from "../lib/creator-taste";
import { writingRules } from "../lib/writing-rules";
import { draftSchema } from "../lib/ai/model";
import { editorialDesk, polish } from "../lib/editorial-desk";
import { contrast } from "../lib/design";
import { artPlan } from "../lib/carousel-direction";
import { formatSignals } from "../lib/growth-plan";
import { deliveryBeats, emphasisAt, shotList } from "../lib/delivery";
import { shotSignature } from "../lib/style-lab";
import { silenceRanges } from "../lib/edit";

const story =
  "Last Friday my camera broke. I borrowed a tripod. The shop was quiet. Sunlight hit the ceiling. A customer laughed. We tried another angle. My assistant spotted a reflection. The window became our light. Our frame finally worked. Everyone took a break. I saved the setup. Now we film at noon.";
test("voice pack uses only traceable excerpts, spaced drafts and explicit approval", () => {
  const original = passages(story),
    start = "2026-03-03",
    strategy = { ...initial, intent: "Sell" as const };
  const items = voiceCampaign(original, start, strategy, "Studio");
  assert.equal(items.length, 15);
  assert.equal(new Set(items.map((i) => i.date)).size, 15);
  assert.ok(
    items.every(
      (i) =>
        !i.approved && i.source.every((n) => i.body.includes(original[n].text)),
    ),
  );
  assert.equal(
    voiceCampaign(original, start, initial, "Studio").some(
      (i) => i.kind === "Promotion",
    ),
    false,
  );
  assert.equal(
    voiceCampaign(passages("Hello world. Hello world."), start, initial).filter(
      (i) => i.kind === "Story",
    ).length,
    1,
  );
  items[0].approved = true;
  assert.equal(
    recover({ version: 1, strategy, original, start, items }).items[0].approved,
    false,
  );
  const files = packFiles(items, original, strategy, true);
  assert.equal(Object.keys(files).filter((n) => n.endsWith(".txt")).length, 1);
  assert.ok(
    Object.values(files).some((v) =>
      new TextDecoder().decode(v).includes("Passage "),
    ),
  );
});
test("personal stories need both sharing controls and respect manual classification", () => {
  const note = {
    category: "Personal story" as const,
    id: randomUUID(),
    enabled: true,
    text: "I used to shoot too late.",
    title: "Sunset",
    shelf: "Mistake" as const,
  };
  assert.equal(classifyStory(note.text), "Transformation");
  assert.deepEqual(storyIdeas([note], false), []);
  assert.deepEqual(storyIdeas([{ ...note, enabled: false }], true), []);
  assert.match(storyIdeas([note], true)[0].topic, /undo/);
});
test("insufficient, conflicting, stale and unrelated ratings cannot guide a draft", () => {
  const votes = Array.from({ length: 3 }, () =>
    opinion.parse({
      piece: randomUUID(),
      version: 2,
      at: "2026-01-01T00:00:00.000Z",
      choice: "Remember this edit",
      kind: "reel",
      traits: ["question"],
      removed: ["number"],
    }),
  );
  assert.deepEqual(tasteGuidance(votes.slice(1), "reel"), []);
  assert.equal(tasteGuidance(votes, "reel").length, 2);
  assert.deepEqual(tasteGuidance(votes, "carousel"), []);
  assert.deepEqual(tasteGuidance(votes, "reel", "2026-02-01"), []);
  assert.deepEqual(
    tasteGuidance(
      [
        {
          ...votes[0],
          choice: "Less like this",
          removed: [],
          traits: ["number", "question"],
        },
        ...votes.slice(1),
      ],
      "reel",
    ),
    ["Avoid number in the opening."],
  );
});
const draft = draftSchema.parse({
  lines: [
    "Today the camera broke",
    "Here’s the thing, we had no light.",
    "I stood by the window.",
    "I moved the chair.",
    "Try this before moving.",
    "Save this.",
  ],
  variants: [
    "A camera broke",
    "Today the camera broke",
    "Sunlight fixed our shot",
  ],
  caption: "Open the window.",
  angle: "Demo",
  topic: "Camera light",
  intent: "Grow",
  platform: "Instagram",
  kind: "carousel",
  mode: "Teach",
  source: "",
  reader: "",
  links: [],
  duration: 30,
  style: {
    palette: ["#ffffff", "#ffffff", "#ffaaaa"],
    fonts: "Sans",
    alignment: "center",
    size: 86,
  },
});
test("editorial review penalizes repeated hooks, respects protected copy and avoids score regression", () => {
  const rules = writingRules.parse({});
  const review = editorialDesk(draft, rules);
  assert.equal(review.jobs.length, 8);
  assert.ok(review.score > editorialDesk(draft, rules, [draft.lines[0]]).score);
  const result = polish(draft, rules, [0, 1]);
  assert.deepEqual(result.next.lines.slice(0, 2), draft.lines.slice(0, 2));
  assert.ok(result.score >= result.before);
  assert.ok(polish(draft, rules, [0]).next.lines[1].startsWith("we"));
});
test("design directions preserve protected text, contrast and valid layouts", () => {
  const { next, roles } = artPlan(
    draft,
    "Luxury magazine, negative space, larger typography, fewer words #fefefe",
    [1],
  );
  draftSchema.parse(next);
  assert.equal(next.style.fonts, "Serif");
  assert.equal(next.style.layouts?.length, 6);
  assert.equal(roles.at(-1), "Next step");
  assert.ok(contrast(next.style.palette) >= 4.5);
  assert.deepEqual(next.lines, draft.lines);
});
test("business signals distinguish unmeasured outcomes, zeroes and recent performance", () => {
  const now = new Date("2026-04-01");
  const rows = Array.from({ length: 4 }, () => ({
    platform: "Instagram",
    format: "Reel",
    published: new Date("2026-03-20"),
    id: randomUUID(),
    reach: 100,
    likes: 1,
    saves: 2,
    shares: 3,
    comments: 0,
    title: "Post",
  }));
  const outcomes = Object.fromEntries(
    rows
      .slice(0, 3)
      .map((r, i) => [
        r.id,
        { leads: 2, qualified: i, external: 0, bookings: 0 },
      ]),
  );
  const signals = formatSignals(rows, outcomes, now);
  assert.deepEqual(
    signals.map((s) => [s.rate, s.n]),
    [
      [50, 4],
      [10, 3],
    ],
  );
  rows[1].published = now;
  assert.equal(formatSignals(rows, outcomes, now).length, 1);
  assert.deepEqual(formatSignals(rows, {}, new Date("2027-01-01")), []);
});
test("voice emphasis uses local audio, avoids boundaries and suggests only retained cutaways", () => {
  const words = Array.from({ length: 8 }, (_, i) => ({
    start: i,
    end: i + 0.5,
    word: i === 4 ? "results" : "other",
  }));
  const beats = deliveryBeats(
    words,
    new Float32Array(8000).fill(0.02).fill(0.12, 4000, 4500),
    1000,
  );
  assert.deepEqual(beats, [4.25]);
  assert.equal(emphasisAt(beats, 4, 6, 4.25), 0);
  assert.equal(emphasisAt(beats, 0, 6, 4.25), 0.04);
  assert.equal(shotList(words).length, 1);
  assert.equal(
    shotList(words.map((w) => ({ ...w, decision: "cut" }))).length,
    0,
  );
  const audio = new Float32Array(96000).fill(0.1, 0, 24000).fill(0.1, 72000);
  assert.equal(silenceRanges(audio, true).length, 1);
  assert.equal(
    silenceRanges(audio, true, [{ start: 0, end: 0.5, word: "Why?" }]).length,
    0,
  );
});
test("large scene changes never register as zoom or caption animation", () => {
  const frames = [0, 255, 255, 255].map((n) =>
    new Uint8Array(160 * 90).fill(n),
  );
  assert.deepEqual(shotSignature(frames, 160, 2, "upper"), {
    secondsPerShot: 1,
    zooms: 0,
    ramps: 0,
    typeChanges: 0,
  });
});
