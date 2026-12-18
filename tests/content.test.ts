import { dnaSchema, fingerprint, guidanceFor } from "../lib/creative-dna";
import { standard, QualityBlock, type CheckResult } from "../lib/writing-rules";
import { reviewGenerated } from "../lib/editorial-checks";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { instant, peak, local } from "../lib/calendar";
import { generate } from "../lib/ai/provider";
import { lint } from "../lib/ai/lint";
import { subtitles } from "../lib/render";
import { importCaptions, money } from "../lib/brand";
import { check, draftSchema, requestSchema } from "../lib/ai/model";
test("reject nonexistent and ambiguous local times and calculate repeated best hour", () => {
  assert.throws(() => instant("2026-03-08T02:30", "America/New_York"));
  assert.throws(() => instant("2026-11-01T01:30", "America/New_York"));
  const published = instant("2026-12-12T08:30", "America/New_York");
  assert.equal(local(published, "UTC"), "2026-12-12T13:30");
  const stats = Array.from({ length: 8 }, (_, i) => ({
    published: new Date(+published + (i % 2) * 3600000 + i * 86400000),
    likes: i % 2 ? 10 : 2,
    saves: 0,
    comments: 0,
    shares: 0,
    reach: 100,
    platform: "Instagram",
  }));
  assert.equal(peak(stats, "UTC", "Instagram"), "14:00");
  assert.equal(peak(stats.slice(1), "UTC", "Instagram"), undefined);
  assert.equal(peak(stats, "UTC", "TikTok"), undefined);
});
test("import deduplicates posts and prices are stored in minor units", () => {
  assert.equal(
    importCaptions(
      '[{"caption":"One"},{"media":[{"title":"Two"}]},"One"]',
      true,
    ),
    "One\n\nTwo",
  );
  assert.throws(() => importCaptions("{}", true));
  const data = {
    price: "19.99",
    currency: "CAD",
    name: "Guide",
    goal: "Book a call",
    details: "Download",
    instructions: "",
    keyword: "",
  };
  assert.equal(money.parse(data).price, 1999);
  for (const price of ["-2", "2.999", "NaN"])
    assert.equal(money.safeParse({ ...data, price }).success, false);
});
test("copy checks, timed subtitles and retry with a mock provider", async () => {
  for (const word of [
    "Level up",
    "You can. You will. You do.",
    "It’s not luck, it’s work",
    "Start!",
    "Try — again",
  ])
    assert.ok(lint(word));
  const req = requestSchema.parse({
    kind: "reel",
    mode: "Teach",
    topic: "Writing",
    key: randomUUID(),
    platform: "Instagram",
    intent: "Grow",
    ai: true,
    count: 7,
  });
  const copy = {
    lines: [
      "Write for ten minutes",
      "Begin at noon",
      "Switch off alerts",
      "Try a timer",
      "Save for later",
    ],
    caption: "First draft",
    variants: [
      "When do you write?",
      "Switch off the alerts.",
      "My writing routine.",
    ],
    angle: "Learn",
  };
  const d = draftSchema.parse({
    ...req,
    ...copy,
    links: [],
    source: "test",
    duration: 60,
    reader: "Writers",
    style: {
      fonts: "Mono",
      palette: ["#ffffff", "#000000", "#ff0000"],
      alignment: "left",
      size: 80,
    },
  });
  assert.match(subtitles(d), /00:01:00,000/);
  assert.ok(check({ ...d, caption: "Game changer" }));
  process.env.ANTHROPIC_API_KEY = "mock";
  process.env.ANTHROPIC_MODEL = "mock";
  let attempts = 0;
  const res = await generate(req, d, {}, async () =>
    Response.json({
      content: [
        {
          type: "text",
          text: JSON.stringify(
            ++attempts === 1 ? { ...copy, caption: "Game changer" } : copy,
          ),
        },
      ],
    }),
  );
  let revisions = 0;
  const checked = await generate(
    req,
    d,
    {
      approvedSources: [
        { category: "Post", text: "An example of writing before lunch." },
      ],
    },
    async (_, init) => {
      revisions++;
      if (revisions === 2)
        assert.match(String(init?.body), /Remove unsourced figures/);
      return Response.json({
        content: [
          {
            type: "text",
            text: JSON.stringify(
              revisions === 1
                ? { ...copy, caption: "My reach grew by 94%." }
                : copy,
            ),
          },
        ],
      });
    },
  );
  assert.equal(revisions, 2);
  const source = "My personal reference starts with this unusual phrase today";
  const dna = dnaSchema.parse({
    pins: [{ kind: "reel", feature: "question", mode: "yes" }],
    rejects: [{ kind: "reel", opening: "Not my style", reason: "voice" }],
    references: [{ kind: "reel", title: "Private example", body: source }],
  });
  const profile = fingerprint(dna, "reel", []);
  for (const mistake of [
    { caption: source },
    { variants: ["NOT my-style", ...copy.variants.slice(1)] },
  ]) {
    let attempts = 0;
    const audit: CheckResult[] = [];
    const personalized = await generate(
      req,
      d,
      { creativeDNA: guidanceFor(profile) },
      async (_, init) => {
        attempts++;
        assert.doesNotMatch(
          String(init?.body),
          /not my style|personal reference starts|Private example/i,
        );
        return Response.json({
          content: [
            {
              type: "text",
              text: JSON.stringify(
                attempts === 1 ? { ...copy, ...mistake } : copy,
              ),
            },
          ],
        });
      },
      {
        rules: standard,
        record: (r) => audit.push(r),
        memory: { profile, references: [source] },
      },
    );
    assert.equal(attempts, 2);
    assert.equal(personalized.lines[0], copy.variants[0]);
    assert.equal(personalized.variants[0], personalized.lines[0]);
    assert.deepEqual(audit, [{ result: "repaired", reason: "writing" }]);
  }
  const outcomes: CheckResult[] = [];
  const rules = { ...standard, banned: ["special phrase"] };
  for (const repair of [true, false]) {
    let calls = 0;
    const checkedCopy = generate(
      req,
      d,
      {},
      async (_, init) => {
        calls++;
        const body = JSON.parse(String(init?.body));
        assert.doesNotMatch(body.system, /special phrase/);
        assert.match(body.messages[0].content, /special phrase/);
        return Response.json({
          content: [
            {
              type: "text",
              text: JSON.stringify(
                repair && calls === 2
                  ? copy
                  : { ...copy, caption: "A SPECIAL-phrase" },
              ),
            },
          ],
        });
      },
      { rules, record: (r) => outcomes.push(r) },
    );
    if (repair) assert.equal((await checkedCopy).caption, copy.caption);
    else await assert.rejects(checkedCopy, QualityBlock);
    assert.equal(calls, 2);
  }
  assert.deepEqual(outcomes, [
    { result: "repaired", reason: "rules" },
    { result: "blocked", reason: "rules" },
  ]);
  const quote = { ...d, caption: "A client said “I write most mornings.”" };
  assert.match(
    reviewGenerated(quote, {
      approvedSources: [{ category: "Post", text: quote.caption }],
    }),
    /unsourced customer/,
  );
  assert.equal(
    reviewGenerated(quote, {
      approvedSources: [
        { category: "Approved testimonial", text: "I write most mornings." },
      ],
    }),
    "",
  );
  assert.equal(checked.caption, copy.caption);
  assert.equal(res.caption, copy.caption);
  assert.deepEqual(res.variants, [copy.lines[0], ...copy.variants.slice(0, 2)]);
  await assert.rejects(
    generate(req, d, {}, async () =>
      Response.json({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              ...copy,
              variants: [
                copy.lines[0],
                copy.lines[0] + "?",
                "Just one alternative.",
              ],
            }),
          },
        ],
      }),
    ),
    /Invalid generated copy/,
  );
  assert.equal(attempts, 2);
  await assert.rejects(
    generate(
      { ...req, kind: "trend" },
      d,
      { secret: true },
      async (_, init) => {
        assert.doesNotMatch(String(init?.body), /secret/);
        return Response.json({
          content: [
            {
              type: "text",
              text: JSON.stringify({ ...copy, lines: copy.lines.slice(0, 3) }),
            },
          ],
        });
      },
    ),
  );
});
import { seal, openToken, exchange, captions } from "../lib/instagram";
import { randomBytes } from "node:crypto";
test("Meta exchange and authenticated encryption bind tokens to account and workspace", async () => {
  const key = randomBytes(32),
    sealed = seal("example", key, "a:1");
  assert.equal(openToken(sealed, key, "a:1"), "example");
  assert.throws(() => openToken(sealed, key, "b:1"));
  assert.throws(() => openToken(sealed, randomBytes(32), "a:1"));
  const c = {
    key,
    version: "v23.0",
    client_id: "mock",
    secret: "mock",
    redirect_uri: "https://example.test/api/instagram/callback",
  };
  const responses = [
    { access_token: "short" },
    { access_token: "long", expires_in: 5000 },
    { user_id: "123", username: "writer", account_type: "BUSINESS" },
    { data: [{ caption: "A first draft" }, {}] },
  ];
  const mock = async () => Response.json(responses.shift());
  const result = await exchange(c, "code", mock);
  assert.equal(result.token, "long");
  assert.equal(await captions(c, result.token, mock), "A first draft");
});

import { plannerExport } from "../lib/planner-export";
test("calendar export folds Unicode, escapes injected lines and omits unscheduled drafts", () => {
  const id = randomUUID(),
    post = {
      id,
      title: "🎥".repeat(51) + ",;\\\r\nEND:VEVENT",
      platform: "Instagram",
      scheduledFor: new Date("2026-12-15T08:00Z"),
    };
  const file = plannerExport(
    [post, { ...post, title: "Hidden", scheduledFor: null }],
    "https://example.org",
  );
  assert.ok(file.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
  assert.equal(file.split("\r\nEND:VEVENT").length, 2);
  assert.ok(!file.includes("Hidden"));
  assert.ok(file.replaceAll("\r\n ", "").includes("🎥".repeat(51)));
  assert.ok(file.includes("DTSTART:20261215T080000Z"));
  assert.ok(file.includes("TRIGGER:-PT15M"));
});
