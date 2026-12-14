import { test } from "node:test";
import assert from "node:assert/strict";
import { rankPosts } from "../lib/performance";
import { insights, postLink } from "../lib/instagram";
const post = {
  id: "one",
  platform: "Instagram",
  published: new Date("2026-01-01T12:00:00Z"),
  reach: 1000,
  likes: 20,
  saves: 10,
  comments: 6,
  shares: 4,
};
test("Engagement includes all four actions, ranks by rate and scores against combined reach", () => {
  const { ranked, reach, average, total } = rankPosts([
    post,
    { ...post, id: "two", reach: 100 },
    {
      ...post,
      id: "three",
      reach: 1000,
      likes: 0,
      saves: 0,
      comments: 0,
      shares: 0,
    },
    { ...post, id: "invalid", reach: 0 },
  ]);
  assert.equal(reach, 2100);
  assert.equal(total, 80);
  assert.equal(average, 100 * (80 / 2100));
  assert.deepEqual(
    ranked.map((p) => [p.post.id, p.engagement, p.rank, p.score]),
    [
      ["two", 40, 1, 10],
      ["one", 4, 2, 5],
      ["three", 0, 3, 1],
    ],
  );
  assert.match(ranked[0].worked, /200.0 likes/);
  assert.match(ranked[2].lagged, /0.0 likes/);
});
test("Single posts, zero engagement and ties give stable scores and qualified explanations", () => {
  const single = rankPosts([post]).ranked[0];
  assert.equal(single.score, 5);
  assert.match(single.lagged, /second post/);
  assert.equal(
    rankPosts([{ ...post, likes: 0, shares: 0, saves: 0, comments: 0 }])
      .ranked[0].score,
    1,
  );
  const { ranked } = rankPosts([post, { ...post, id: "another" }]);
  assert.deepEqual(
    ranked.map((r) => r.rank),
    [1, 1],
  );
  assert.equal(rankPosts([]).average, 0);
});
test("Insights rebuilds pagination requests on Graph and does not duplicate media or follow a looping cursor", async () => {
  const requests: URL[] = [];
  const result = await insights(
    {
      key: Buffer.alloc(32),
      client_id: "test",
      version: "v23.0",
      secret: "mock",
      redirect_uri: "https://example.test",
    },
    "mock",
    async (url) => {
      requests.push(new URL(String(url)));
      const media = {
        id: "123",
        media_type: "VIDEO",
        media_product_type: "REELS",
        timestamp: post.published.toISOString(),
        like_count: 0,
        comments_count: 1,
        insights: {
          data: ["reach", "saved", "shares"].map((name, i) => ({
            name,
            values: [{ value: [80, 4, 0][i] }],
          })),
        },
      };
      return Response.json({
        data:
          requests.length === 1
            ? [media]
            : [
                media,
                { ...media, id: "124" },
                {
                  ...media,
                  id: "125",
                  like_count: undefined,
                  permalink: "https://www.instagram.com/reel/ok/?tracking=1",
                },
              ],
        paging: {
          next: "https://example.test/unused",
          cursors: { after: "page2" },
        },
      });
    },
  );
  assert.equal(result.unranked.length, 1);
  assert.equal(
    result.unranked[0].permalink,
    "https://www.instagram.com/reel/ok/",
  );
  assert.equal(result.unranked[0].likes, undefined);
  assert.equal(postLink("https://www.instagram.com.evil.test/p/test/"), null);
  assert.equal(postLink("https://www.instagram.com/redirect?to=example"), null);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].origin, requests[1].origin);
  assert.equal(requests[1].searchParams.get("after"), "page2");
  assert.deepEqual(
    result.rows.map((r) => r.external),
    ["ig:123", "ig:124"],
  );
  assert.equal(result.rows[1].format, "Reel");
});
