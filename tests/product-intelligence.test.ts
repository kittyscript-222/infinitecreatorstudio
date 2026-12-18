import test from "node:test";
import assert from "node:assert/strict";
import { deliveryAlert } from "../lib/agency";
import { growthPlan, commercialRows } from "../lib/growth-plan";
import { conversationAdvice } from "../lib/client-insights";
import { preferences } from "../lib/radar-order";
import { validatePattern, performanceEvidence } from "../lib/dna-evidence";
import { studioMix, mixTargets } from "../lib/campaign-studio";
import { packFiles } from "../lib/campaign-pack";
import { initial, recover } from "../lib/campaign-plan";
const now = new Date("2026-04-20T12:00:00Z"),
  day = 86400000;
const posts = [
  "Window light",
  "Travel bag",
  "Market research",
  "Audience survey",
  "Book review",
  "Public speaking",
].map((title, i) => ({
  id: String(i),
  title,
  reach: 1000,
  likes: i ? 4 : 100,
  comments: 5,
  saves: 5,
  shares: 6,
  format: "Reel",
  platform: "Instagram",
  intent: "Grow",
  published: new Date(+now - (i + 2) * day),
}));

test("Today requires comparable results and gives linked purchases priority over likes", () => {
  assert.equal(growthPlan(posts.slice(0, 4), {}, "Engagement", now), undefined);
  assert.equal(growthPlan(posts, {}, "Engagement", now)?.source, "0");
  const rows = commercialRows(
    posts,
    {},
    ["usd", "eur"].map((currency) => ({
      currency,
      post: posts[2],
      amount: 100,
      count: 1,
    })),
  );
  assert.equal(rows[2].sales.length, 2);
  assert.equal(
    growthPlan(posts, { "2": rows[2].metrics }, "Engagement", now)?.source,
    "2",
  );
  const gap = growthPlan(posts, {}, "Engagement", now, {
    name: "Course",
    id: "abc",
    avatarId: null,
  });
  assert.equal(gap?.seed.intent, "Sell");
  assert.ok(gap?.seed.title.includes("Course"));
});
test("Radar rewards repeated commercial outcomes while discouraging overuse", () => {
  const topic = {
    title: "Creative portrait lighting",
    platform: "Instagram",
    id: "a",
    intent: "Sell",
  };
  const signal = { ...topic, recent: false, converted: true, lead: false };
  const score = (history: (typeof signal)[]) =>
    preferences([topic], new Set(), [], {
      winners: [],
      pillars: [],
      offerNames: [],
      history,
    }).get("a")!.score;
  assert.equal(score([signal]), 0);
  assert.equal(score([signal, { ...signal, platform: "TikTok" }]), 0);
  assert.ok(
    score([signal, signal]) >
      score([
        { ...signal, recent: true },
        { ...signal, recent: true },
      ]),
  );
});
test("Pattern advice needs successive evidence and stops on reversal or unavailable timestamps", () => {
  assert.equal(validatePattern(Array(7).fill(true)).ready, false);
  assert.equal(validatePattern(Array(12).fill(true)).ready, true);
  assert.equal(
    validatePattern([...Array(20).fill(true), false, false]).ready,
    false,
  );
  const examples = Array.from({ length: 35 }, (_, i) => ({
    ...posts[0],
    id: String(i),
    published: new Date(+now - (i + 2) * 2 * day),
    title: i % 2 ? "Try something new?" : "Try something new.",
    likes: i % 2 ? 100 : 2,
  }));
  const known = examples.map((p) => ({
    ...p,
    updatedAt: new Date(+p.published + day),
  }));
  assert.equal(
    performanceEvidence(known, "Engagement", now, "reel", "Instagram")
      .recommendation?.id,
    "question",
  );
  assert.equal(
    performanceEvidence(
      examples.map((p) => ({ ...p, updatedAt: now })),
      "Engagement",
      now,
      "reel",
      "Instagram",
    ).validation.count,
    0,
  );
});
test("Campaign mix maps every excerpt to its source and exports only reviewed work", () => {
  const clips = Array.from({ length: 18 }, (_, i) => ({
    start: i * 30,
    length: 25,
    text: Array.from(
      { length: 5 },
      (_, k) =>
        "Point" +
        i +
        "-" +
        k +
        " detail" +
        i +
        " fact" +
        i +
        " lesson" +
        i +
        ".",
    ).join(" "),
  }));
  const plan = { ...initial, intent: "Sell" as const };
  const items = studioMix(
    clips,
    "2026-04-22",
    plan,
    { phrase: "PRIVATE", objection: { concern: "PRIVATE", answer: "PRIVATE" } },
    "Workshop",
  );
  for (const [key, count] of Object.entries(mixTargets))
    assert.equal(items.filter((i) => i.kind === key).length, count, key);
  assert.equal(new Set(items.map((i) => i.date)).size, 36);
  assert.ok(
    items.every(
      (i) =>
        i.source.every((n) => clips[n]) &&
        !i.approved &&
        !i.body.includes("PRIVATE"),
    ),
  );
  assert.equal(packFiles(items, clips, plan)["schedule.csv"], undefined);
  items[0].approved = true;
  assert.equal(
    new TextDecoder()
      .decode(packFiles(items, clips, plan)["schedule.csv"])
      .split("\r\n").length,
    2,
  );
  assert.ok(
    recover({
      version: 1,
      start: "2026-04-22",
      strategy: plan,
      original: clips,
      items,
    }).items.every((i) => !i.approved),
  );
  assert.ok(
    !studioMix([clips[0], clips[0]], "2026-04-22", initial).some(
      (i) => i.kind === "Promotion",
    ),
  );
});
test("Thread guidance honors opt-outs, human requests and attempted replies", () => {
  const messages = ["What is the cost?", "How much?"].map((body, i) => ({
    body,
    sent: new Date(+now + i),
    state: "inbound",
  }));
  const last = (body: string, state = "inbound") => ({
    body,
    state,
    sent: new Date(+now + 5),
  });
  assert.match(conversationAdvice(messages.reverse())!, /again/);
  assert.match(conversationAdvice([...messages, last("stop")])!, /Opt-out/);
  assert.match(
    conversationAdvice([...messages, last("Can I speak to a manager?")])!,
    /person/,
  );
  assert.match(
    conversationAdvice([last("sent", "unknown"), ...messages])!,
    /Verify/,
  );
  assert.ok(!conversationAdvice(messages)?.includes("How much"));
});
test("Agency urgency uses the absolute deadline and flags blocked profiles", () => {
  const load = {
    drafts: 1,
    changes: 0,
    review: 0,
    ready: 0,
    scheduled: 0,
    pending: 0,
  };
  const deadline = {
    id: "1",
    title: "Post",
    stage: "draft" as const,
    at: new Date(+now + 2 * day).toISOString(),
  };
  assert.ok(deliveryAlert({ ...load, deadline }, false, now)?.urgent);
  assert.equal(deliveryAlert(load, false, now), undefined);
  assert.ok(deliveryAlert(load, true, now)?.urgent);
});
