import test from "node:test";
import assert from "node:assert/strict";
import { findRetakes, parseRetakes, speechWords } from "../lib/retakes";
const cut = { first: 0, last: 1, reason: "false start" };
test("retake suggestions must be ordered, bounded and conservative", () => {
  assert.deepEqual(parseRetakes({ cuts: [] }, 4), []);
  for (const cuts of [
    [cut, cut],
    [{ ...cut, last: 3 }],
    [{ ...cut, first: 2 }],
    [{ ...cut, first: 4, last: 4 }],
    [{ ...cut, reason: "arbitrary" }],
    [{ ...cut, first: 0.5 }],
  ])
    assert.throws(() => parseRetakes({ cuts }, 4));
  assert.throws(() => speechWords.parse(["a", " "]));
  assert.throws(() => speechWords.parse(Array(501).fill("one")));
  assert.throws(() => speechWords.parse(Array(200).fill("abc".repeat(20))));
});
test("only complete Claude tool decisions can propose transcript changes", async () => {
  const words = ["I", "was", "I", "am", "here"];
  const send: typeof fetch = async (url, init) => {
    assert.equal(url, "https://api.anthropic.com/v1/messages");
    const body = JSON.parse(String(init?.body));
    assert.deepEqual(
      JSON.parse(body.messages[0].content),
      words.map((w, i) => [i, w]),
    );
    return Response.json({
      stop_reason: "tool_use",
      content: [
        { type: "tool_use", name: "suggest_cuts", input: { cuts: [cut] } },
      ],
    });
  };
  assert.deepEqual(await findRetakes(words, "test", send), [cut]);
  await assert.rejects(
    findRetakes(words, "test", async () =>
      Response.json({ stop_reason: "max_tokens", content: [] }),
    ),
  );
  await assert.rejects(
    findRetakes(words, "test", async () => new Response(null, { status: 429 })),
  );
});
