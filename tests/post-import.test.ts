import test from "node:test";
import assert from "node:assert/strict";
import { readPosts } from "../lib/read-posts";
import { batchSchema, recordKey } from "../lib/post-import";
import { InsightError, insights } from "../lib/instagram";

const header =
  "\ufeffPost ID,Account username,Description,Publish time,Post type,Reach,Likes,Shares,Comments,Saves";
const fixture =
  '1234567890123456789,@studio,"Intro, workshop\nNext line",01/15/2025 10:00,IG reel,"1,300",28,0,7,15';
test("CSV reads a Meta export as text, handles quoted newlines and keeps large media IDs exact", () => {
  const { rows, errors } = readPosts(
    [header, fixture, fixture].join("\n"),
    "America/Lima",
    "studio",
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, "Intro, workshop");
  assert.equal(rows[0].reach, 1300);
  assert.equal(rows[0].shares, 0);
  assert.equal(rows[0].format, "Reel");
  assert.equal(rows[0].published, "2025-01-15T15:00:00.000Z");
  assert.equal(recordKey(rows[0]), "Instagram:1234567890123456789");
  assert.match(errors[0], /Duplicate/);
  assert.equal(batchSchema.safeParse(rows).success, true);
  assert.equal(batchSchema.safeParse(Array(201).fill(rows[0])).success, false);
});
test("Missing counts, wrong accounts, future dates and invalid local times are excluded", () => {
  const csv = [
    header,
    fixture.replace(",28,0,", ",28,,"),
    fixture.replace("@studio", "@other"),
    fixture.replace("2025", "2999"),
    fixture.replace("01/15/2025 10:00", "11/02/2025 01:30"),
    fixture.replace("28,0", "-2,0"),
  ].join("\n");
  const { rows, errors } = readPosts(csv, "America/New_York", "studio");
  assert.equal(rows.length, 0);
  assert.equal(errors.length, 5);
  assert.match(errors[0], /shares/);
  assert.match(errors[1], /account/);
  assert.match(errors[2], /published/);
  assert.match(errors[3], /time zone/);
  assert.match(errors[4], /likes/);
  assert.throws(() => readPosts("title,format\na,b", "UTC"), /Missing/);
  assert.throws(
    () => readPosts([header, ...Array(201).fill(fixture)].join("\n"), "UTC"),
    /200 posts/,
  );
});
const config = {
  key: Buffer.alloc(32),
  client_id: "fixture",
  version: "v27.0",
  secret: "mock",
  redirect_uri: "https://example.test",
};
test("Media-only permissions import available measurements without creating ranked data", async () => {
  const urls: URL[] = [];
  const result = await insights(config, "fb:123:test", async (raw) => {
    urls.push(new URL(String(raw)));
    return urls.length === 1
      ? Response.json({ error: { code: 10 } }, { status: 400 })
      : Response.json({
          data: [
            {
              id: "123",
              media_type: "IMAGE",
              timestamp: "2025-11-01T13:00:00Z",
              like_count: 14,
            },
          ],
        });
  });
  assert.equal(urls.length, 2);
  assert.equal(urls[0].origin, urls[1].origin);
  assert.doesNotMatch(urls[1].search, /insights/);
  assert.equal(result.limited, true);
  assert.equal(result.unranked[0].likes, 14);
  assert.equal(result.rows.length, 0);
});
test("Expired tokens, temporary failures and throttling do not get a second request or leak provider text", async () => {
  for (const [code, status, issue] of [
    [190, 400, "access"],
    [613, 400, "limits"],
    [1, 500, "temporary"],
  ] as const) {
    let calls = 0;
    await assert.rejects(
      insights(config, "fixture", async () => {
        calls++;
        return Response.json(
          { error: { code, message: "private" } },
          { status },
        );
      }),
      (e) =>
        e instanceof InsightError &&
        e.issue === issue &&
        !e.message.includes("private"),
    );
    assert.equal(calls, 1);
  }
});

test("A rejected media expansion falls back to individual measurements on the configured Graph host", async () => {
  const calls: URL[] = [];
  const output = await insights(config, "fb:123:test", async (raw) => {
    calls.push(new URL(String(raw)));
    if (calls.length === 1)
      return Response.json({ error: { code: 100 } }, { status: 400 });
    if (calls.length === 2)
      return Response.json({
        data: [
          {
            id: "124",
            media_type: "IMAGE",
            timestamp: "2025-11-01T13:00:00Z",
            like_count: 14,
            comments_count: 3,
          },
        ],
      });
    return Response.json({
      data: ["reach", "saved", "shares"].map((name, i) => ({
        name,
        values: [{ value: [200, 0, 5][i] }],
      })),
    });
  });
  assert.equal(calls.length, 3);
  assert.equal(calls[2].origin, "https://graph.facebook.com");
  assert.equal(calls[2].pathname, "/v27.0/124/insights");
  assert.equal(calls[2].searchParams.get("metric"), "reach,saved,shares");
  assert.equal(output.rows[0].reach, 200);
  assert.equal(output.rows[0].saves, 0);
  assert.equal(output.limited, false);
  assert.equal(output.denied, false);
});
test("Individual reads stop immediately on a permission denial and preserve basic posts", async () => {
  let calls = 0;
  const output = await insights(config, "test", async () => {
    calls++;
    if (calls !== 2)
      return Response.json(
        { error: { code: calls === 1 ? 100 : 10 } },
        { status: 400 },
      );
    return Response.json({
      data: ["123", "124"].map((id) => ({
        id,
        media_type: "IMAGE",
        timestamp: "2025-11-01T13:00:00Z",
        like_count: 14,
        comments_count: 3,
      })),
    });
  });
  assert.equal(calls, 3);
  assert.equal(output.denied, true);
  assert.equal(output.unranked.length, 2);
});
