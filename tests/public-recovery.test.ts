import { createCanvas } from "@napi-rs/canvas";
import { draw } from "../lib/render";
import test from "node:test";
import assert from "node:assert/strict";
import { example, deckFile, openDeck, encodeDeck } from "../lib/local-deck";
import {
  applyTiming,
  readRehearsal,
  prepareScript,
  openScript,
} from "../lib/prompter";
import {
  matchesTerms,
  plans,
  checkoutPayload,
  belongsToWorkspace,
} from "../lib/commerce/catalog";
import type Stripe from "stripe";
import { validReport } from "../lib/failures";
import { localBenchmark } from "../scripts/local-benchmark";

test("editable carousel backups round trip templates, blank slides and Unicode", async () => {
  const deck = {
    ...example,
    lines: ["First", "", "🌕 नमस्ते"],
    style: { ...example.style, template: "Studio mix" as const },
  };
  assert.deepEqual((await openDeck(deckFile(deck))).deck, deck);
  assert.equal(await deckFile(deck).text(), encodeDeck(deck));
  for (const bad of [
    { project: deck, background: "https://example.test/a" },
    { project: { ...deck, lines: Array(11).fill("") } },
    { project: { ...deck, style: { ...deck.style, photo: "invalid" } } },
  ])
    await assert.rejects(openDeck(new Blob([JSON.stringify(bad)])));
  await assert.rejects(openDeck(new Blob([new Uint8Array([255])])));
  await assert.rejects(openDeck(new Blob(["x".repeat(5100001)])));
});
test("teleprompter restores completed timing and rejects corrupt recovery data", async () => {
  const text = await openScript(new Blob(["Start here.\r\nNext."]));
  const data = { text, pace: 140, ends: [0.7, 2.2] };
  assert.deepEqual(readRehearsal(JSON.stringify(data)), data);
  assert.equal(applyTiming(prepareScript(text, 140), data.ends).duration, 2.2);
  for (const bad of [
    { pace: 0 },
    { text: "bad\0" },
    { ends: [2, 1] },
    { ends: [2] },
    { ends: [1, "2"] },
    { text: "x".repeat(12001) },
  ])
    assert.throws(() => readRehearsal(JSON.stringify({ ...data, ...bad })));
});
test("simulated monthly prices reject currency, quantity, cadence and price mismatches", () => {
  for (const [key, cents] of [
    ["STUDIO_MONTH", 9900],
    ["PRO_MONTH", 29900],
    ["ELITE_MONTH", 59900],
  ] as const) {
    const value = {
      active: true,
      billing_scheme: "per_unit",
      type: "recurring",
      currency: "usd",
      unit_amount: cents,
      recurring: {
        interval: "month",
        interval_count: 1,
        usage_type: "licensed",
      },
    } as Stripe.Price;
    assert.ok(matchesTerms(key, value));
    for (const mismatch of [
      { active: false },
      { unit_amount: cents - 1 },
      { currency: "eur" },
      { transform_quantity: {} },
      { type: "one_time" },
      { recurring: { ...value.recurring, interval_count: 2 } },
    ])
      assert.equal(
        matchesTerms(key, { ...value, ...mismatch } as Stripe.Price),
        false,
      );
  }
});
test("duplicate checkout IDs are unavailable", (t) => {
  const keys = ["STRIPE_PRICE_STUDIO_MONTH", "STRIPE_PRICE_PRO_MONTH"];
  for (const key of keys) {
    const old = process.env[key];
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
    process.env[key] = "price_same_test";
  }
  const choices = plans().filter((v) => v.price === "price_same_test");
  assert.equal(choices.length, 2);
  assert.ok(choices.every((v) => !v.configured));
});
test("failure telemetry excludes user content", () => {
  const report = {
    operation: "draft.recovery",
    category: "storage",
    reference: "10000000-0000-4000-8000-000000000000",
  };
  assert.ok(validReport(report));
  assert.equal(validReport({ ...report, text: "private" }), false);
});
test("database rehearsal refuses nonlocal fixtures", (t) => {
  const old = process.env.DATABASE_URL;
  t.after(() => {
    if (old === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = old;
  });
  process.env.DATABASE_URL = "postgres://example.invalid/sample";
  assert.throws(() => localBenchmark(), /Local fixtures only/);
});
test("synthetic checkout keeps one-time packs and subscription trials separate", () => {
  const m = {
    workspace_id: "one",
    affiliate_code: "fixture",
    plan: "STUDIO_MONTH",
  };
  const make = (pack: boolean, returning: boolean) =>
    checkoutPayload(
      { price: "price_test", pack },
      "cus_test",
      m,
      "https://example.test/billing",
      returning,
    );
  const trial = make(false, false);
  assert.equal(trial.mode, "subscription");
  assert.equal(trial.subscription_data?.trial_period_days, 7);
  assert.equal(trial.subscription_data?.metadata?.workspace_id, "one");
  assert.equal(trial.client_reference_id, "one");
  assert.equal(
    make(false, true).subscription_data?.trial_period_days,
    undefined,
  );
  const pack = make(true, false);
  assert.equal(pack.mode, "payment");
  assert.ok(pack.invoice_creation?.enabled);
  assert.equal(pack.subscription_data, undefined);
  assert.deepEqual(pack.line_items, [{ price: "price_test", quantity: 1 }]);
});
test("subscription attribution requires both scope identifiers", () => {
  const s = { customer: "a", metadata: { workspace_id: "one" } };
  assert.ok(belongsToWorkspace(s, "a", "one"));
  for (const pair of [
    ["a", "two"],
    ["b", "one"],
    ["", "one"],
    ["a", ""],
  ])
    assert.equal(belongsToWorkspace(s, pair[0], pair[1]), false);
});

test("64 independent ten-slide drafts and maximum-length scripts recover without mixing content", async () => {
  await Promise.all(
    Array.from({ length: 64 }, async (_, n) => {
      const deck = {
        ...example,
        caption: String(n).padEnd(1600, "a"),
        lines: Array.from({ length: 10 }, (_, i) =>
          (n + " / " + i + " café ").padEnd(240, "x"),
        ),
      };
      assert.deepEqual((await openDeck(deckFile(deck))).deck, deck);
      const text = (n + " ").padEnd(12000, "cue ");
      const recovered = readRehearsal(JSON.stringify({ text, pace: 120 }));
      assert.equal(recovered.text, text);
      assert.ok(prepareScript(recovered.text, 120).duration > 0);
    }),
  );
});
test("a full carousel renders ten distinct 1080 by 1350 PNGs", async () => {
  const canvas = createCanvas(1080, 1350);
  const deck = {
    ...example,
    lines: Array.from({ length: 10 }, (_, i) => "Chapter " + (i + 1)),
  };
  const images = new Set<string>();
  for (let i = 0; i < 10; i++) {
    draw(canvas as unknown as HTMLCanvasElement, deck, i, undefined, false);
    const bytes = canvas.toBuffer("image/png");
    assert.equal(bytes.readUInt32BE(16), 1080);
    assert.equal(bytes.readUInt32BE(20), 1350);
    images.add(bytes.toString("base64"));
  }
  assert.equal(images.size, 10);
});
