import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { signed, parseEvents } from "../lib/inbound";
import { replyPlan, deliver, writeReply } from "../lib/agent";
import type { offers } from "../lib/db/schema";
test("webhooks require a matching signature and ignore echoes", () => {
  const b = Buffer.from("example");
  const sig = "sha256=" + createHmac("sha256", "test").update(b).digest("hex");
  assert.equal(signed(b, sig, "test"), true);
  assert.equal(signed(Buffer.from("changed"), sig, "test"), false);
  assert.equal(signed(b, "sha256=", "test"), false);
  const events = parseEvents({
    object: "instagram",
    entry: [
      {
        id: "111",
        time: 1700000000,
        messaging: [
          {
            sender: { id: "777" },
            recipient: { id: "111" },
            timestamp: 12,
            message: { mid: "1", text: "text", is_echo: true },
          },
        ],
        changes: [
          {
            field: "comments",
            value: { id: "999", from: { id: "222" }, text: "plan" },
          },
        ],
      },
    ],
  });
  assert.equal(events.length, 1);
  assert.equal(events[0].channel, "Comment");
});
const product = {
  id: "id",
  name: "Workshop",
  price: 3995,
  currency: "USD",
  keyword: "Plan",
  details: "Digital guide",
  goal: "Sell offer",
} as typeof offers.$inferSelect;
test("agent respects reply window, whole keywords, stop flags and turn cap", () => {
  const rule = { enabled: true, opens: 8, closes: 17, cap: 3, zone: "UTC" };
  const lead = {
    turns: 0,
    product: null,
    stage: "New",
    paused: false,
    blocked: false,
  };
  const now = new Date("2026-12-01T09:00:00Z");
  const input = { body: "PLAN please", channel: "Comment", sent: now };
  const propose = (body: string) =>
    replyPlan({ ...input, body }, lead, [product], rule, now);
  assert.match(propose("plan").suggestion, /39.95/);
  assert.equal(propose("planning").suggestion, "");
  assert.ok(replyPlan(input, lead, [product, product], rule, now).reason);
  for (const state of [{ turns: 3 }, { blocked: true }, { paused: true }])
    assert.ok(
      replyPlan(input, { ...lead, ...state }, [product], rule, now).reason,
    );
  assert.ok(
    replyPlan(input, lead, [product], rule, new Date(+now + 86400000)).reason,
  );
  assert.ok(
    replyPlan(input, lead, [product], rule, new Date(+now + 8 * 3600000))
      .reason,
  );
});
test("reply uses catalog price and private comment recipient with mock providers", async () => {
  const mock = async () =>
    Response.json({
      stop_reason: "end_turn",
      content: [{ type: "text", text: "It costs [PRICE]." }],
    });
  const text = await writeReply("Price?", product, "clear", mock);
  assert.equal(text, "It costs USD 39.95.");
  const sent = await deliver(
    "v23.0",
    "123",
    "mock",
    { comment_id: "456" },
    text,
    async (_, init) => {
      assert.deepEqual(JSON.parse(String(init?.body)).recipient, {
        comment_id: "456",
      });
      return Response.json({ message_id: "test" });
    },
  );
  assert.equal(sent, "test");
});
import { insights, refreshToken } from "../lib/instagram";
import { patterns } from "../lib/calendar";
test("sync skips incomplete results, keeps actual zeros and aggregates by total reach", async () => {
  const media = {
    id: "123",
    media_type: "CAROUSEL_ALBUM",
    timestamp: "2026-01-01T12:00:00Z",
    like_count: 4,
    comments_count: 0,
    insights: {
      data: ["reach", "saved", "shares"].map((name, i) => ({
        name,
        values: [{ value: [100, 2, 0][i] }],
      })),
    },
  };
  const result = await insights(
    {
      key: Buffer.alloc(32),
      client_id: "mock",
      version: "v23.0",
      secret: "mock",
      redirect_uri: "https://example.test",
    },
    "mock",
    async () =>
      Response.json({ data: [media, { ...media, insights: { data: [] } }] }),
  );
  assert.equal(result.skipped, 1);
  const row = result.rows[0];
  assert.equal(row.shares, 0);
  const list = [1, 2, 3].map((i) => ({
    ...row,
    reach: i * 100,
    id: String(i),
  }));
  assert.equal(patterns(list)[0].per, 10);
  assert.equal(patterns(list.slice(1)).length, 0);
  const refreshed = await refreshToken("mock", async () =>
    Response.json({ access_token: "rotated", expires_in: 1000 }),
  );
  assert.equal(refreshed.token, "rotated");
});

test("DM handoff, opt-out and conflicting keywords take precedence over the assigned offer", () => {
  const rule = {
    enabled: true,
    opens: 0,
    closes: 1,
    cap: 4,
    zone: "America/Lima",
  };
  const now = new Date("2026-12-01T05:00:00Z");
  const plan = (body: string, hour?: number) =>
    replyPlan(
      { channel: "DM", sent: now, body },
      {
        turns: 0,
        product: product.id,
        stage: "New",
        paused: false,
        blocked: false,
      },
      [product, { ...product, id: "second", keyword: "Guide" }],
      rule,
      now,
      hour,
    );
  assert.equal(plan("Plan").reason, "");
  assert.equal(plan("Plan", 1).reason, "Outside reply hours");
  assert.equal(plan("STOP plan").reason, "Opted out");
  assert.match(plan("Plan, can I talk to a person?").reason, /Hand off/);
  for (const text of ["Plan or Guide", "ＧＵＩＤＥ"]) {
    assert.match(plan(text).reason, /Conflicting/);
    assert.equal(plan(text).suggestion, "");
  }
});

import { keywordWarning } from "../lib/reply-rules";
test("keyword guidance catches ambiguous phrases without matching word fragments", () => {
  const others = [{ name: "Book", keyword: "plan" }];
  assert.match(keywordWarning("My ＰＬＡＮ!", others), /Book/);
  assert.equal(keywordWarning("planning", others), "");
  assert.match(keywordWarning("STOP", others), /opts people out/);
  assert.match(keywordWarning("!!!", others), /word or number/);
});
