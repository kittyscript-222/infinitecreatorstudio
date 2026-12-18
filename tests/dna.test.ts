import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeReference,
  dnaSchema,
  commonQuestion,
  evaluateChoices,
  fingerprint,
  guidanceFor,
  styleScore,
} from "../lib/creative-dna";
import { performanceEvidence } from "../lib/dna-evidence";
const votes = ["budget", "routine", "work", "practice", "schedule"].map(
  (term) => ({
    kind: "reel" as const,
    chosen: "What changed your " + term + "?",
    other: "You changed your " + term + ".",
  }),
);
test("Only independent past votes predict later choices and mixed preferences abstain", () => {
  const { correct, decided, total } = evaluateChoices(votes, "reel");
  assert.deepEqual([correct, decided, total], [2, 2, 5]);
  assert.equal(evaluateChoices([...votes, votes[2]], "reel").total, 5);
  assert.equal(evaluateChoices(votes, "carousel").total, 0);
  assert.equal(
    dnaSchema.safeParse({
      votes: [
        votes[0],
        { ...votes[0], other: votes[0].chosen, chosen: votes[0].other },
      ],
    }).success,
    false,
  );
  assert.equal(
    guidanceFor(
      fingerprint(dnaSchema.parse({ votes: votes.slice(0, 2) }), "reel", []),
    ),
    undefined,
  );
  const dna = dnaSchema.parse({ votes });
  assert.equal(
    styleScore(fingerprint(dna, "carousel", []), "Are you ready?"),
    0,
  );
  for (const [mode, sign] of [
    ["yes", 1],
    ["no", -1],
    ["ignore", 0],
  ] as const) {
    const p = fingerprint(
      { ...dna, pins: [{ kind: "reel", feature: "question", mode }] },
      "reel",
      [],
    );
    assert.equal(Math.sign(styleScore(p, "Ready?")), sign);
  }
});
test("Changing one's mind and duplicating autosaves cannot strengthen a preference", () => {
  const draft = {
    kind: "reel",
    original: ["A statement", "middle", "close"],
    revised: ["One question?", "new middle", "close"],
    captionBefore: "Before",
    captionAfter: "After",
  };
  const changes = ["1", "2", "3"].map((id) => ({ ...draft, id }));
  const dna = dnaSchema.parse({});
  const inspect = (p: ReturnType<typeof fingerprint>) =>
    p.spans.find((s) => s.feature === "question");
  assert.equal(
    inspect(fingerprint(dna, "reel", [...changes, changes[2]]))?.count,
    3,
  );
  const steps = ["One question?", "Reverted", "One question?"].map(
    (opening, version) => ({ opening, version, captionWords: 2 }),
  );
  const p = fingerprint(
    dna,
    "reel",
    changes.map((c) => ({ ...c, steps })),
  );
  assert.equal(inspect(p)?.count, 0);
  assert.equal(p.cadence, 2);
});
test("References supply structural traits without leaking personal examples, names or raw rejection text", () => {
  const body =
    "Where is private example Willow?\nTen words for a new day.\nReply for details";
  const dna = dnaSchema.parse({
    references: [{ kind: "reel", title: "Confidential", body }],
    rejects: [{ kind: "reel", opening: "Redwood", reason: "salesy" }],
  });
  const r = analyzeReference(body);
  assert.equal(r.lines, 3);
  assert.equal(r.close, "action");
  assert.equal(commonQuestion({ price: 1, timing: 2, fit: 0 }), undefined);
  const guidance = guidanceFor(
    fingerprint(dna, "reel", []),
    commonQuestion({ price: 1, timing: 3, fit: 0 })?.name,
  );
  assert.match(JSON.stringify(guidance), /start dates/);
  assert.doesNotMatch(JSON.stringify(guidance), /Willow|Redwood|Confidential/);
});
test("Performance replay separates formats, excludes immature posts, and withholds weak evidence", () => {
  const now = new Date("2026-05-31T00:00:00Z");
  const posts = Array.from({ length: 22 }, (_, i) => ({
    id: String(i),
    title: i % 2 ? "What happens next?" : "A different approach",
    format: "Reel",
    platform: "Instagram",
    published: new Date(+now - i * 86400000),
    likes: 10,
    comments: 1,
    shares: 1,
    saves: i % 2 ? 20 : 1,
    reach: 200,
  }));
  const run = (rows: typeof posts) =>
    performanceEvidence(rows, "Saves", now, "reel", "Instagram", {
      "1": { bookings: 1, external: 60, leads: 2 },
    });
  const data = run([...posts, { ...posts[1], id: "x", format: "Carousel" }]);
  assert.equal(data.size, 21);
  assert.equal(data.bookings, 1);
  assert.equal(data.tested?.id, "question");
  assert.ok(data.total > 0);
  assert.equal(data.correct, data.total);
  assert.equal(run(posts.slice(0, 6)).tested, undefined);
  assert.equal(run(posts.map((p) => ({ ...p, saves: 10 }))).tested, undefined);
});

test("Tone guidance requires three distinct preferences in one format and disappears after forgetting", () => {
  const dna = dnaSchema.parse({
    votes: votes.slice(0, 3).map((v) => ({ ...v, tone: "wit" })),
  });
  const style = () => guidanceFor(fingerprint(dna, "reel", []));
  assert.match(style()?.tone ?? "", /humor/);
  assert.equal(guidanceFor(fingerprint(dna, "carousel", []))?.tone, undefined);
  dna.votes.pop();
  assert.equal(style()?.tone, undefined);
});
