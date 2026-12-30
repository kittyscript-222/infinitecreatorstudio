import test from "node:test";
import assert from "node:assert/strict";
import { discoverCreators } from "../lib/guide-discovery";

test("Business Discovery handles partial batches without leaking tokens, misattributing posts or inventing counts", async () => {
  const send: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://graph.facebook.com");
    assert.equal(url.pathname, "/v22.0/123");
    assert.equal(
      new Headers(init?.headers).get("authorization"),
      "Bearer private",
    );
    const fields = url.searchParams.get("fields")!;
    if (fields.includes("(missing)"))
      return new Response("private", { status: 400 });
    return Response.json({
      business_discovery: {
        username: "cook",
        media: {
          data: [
            {
              media_type: "VIDEO",
              media_product_type: "REELS",
              caption: "3 dinners",
              comments_count: 0,
              permalink: "https://www.instagram.com/reel/demo/",
              timestamp: "2026-01-20T20:04:03Z",
            },
            { permalink: "https://other.example/missing" },
          ],
        },
      },
    });
  };
  const result = await discoverCreators(
    ["@Cook", "cook", "missing", "wrong"],
    "fb:123:private",
    "v22.0",
    "123",
    send,
  );
  assert.ok(result.results);
  assert.equal(result.results.length, 3);
  assert.equal(result.results[0].posts.length, 1);
  assert.equal(result.results[0].posts[0].comments, 0);
  assert.equal(result.results[0].posts[0].likes, null);
  assert.equal(result.results[0].posts[0].format, "Reel");
  assert.ok(result.results[1].error && result.results[2].error);
  assert.ok(!JSON.stringify(result).includes("private"));
  assert.ok(
    "error" in
      (await discoverCreators(["cook"], "direct", "v22.0", "123", send)),
  );
  await assert.rejects(
    discoverCreators(["broken,handle"], "fb:123:private", "v22.0", "123", send),
  );
});
