import test from "node:test";
import assert from "node:assert/strict";
import { callbackStatus } from "../lib/instagram-callback";
test("App subscription checks match the Instagram object, exact host and both fields without exposing callback URLs", async () => {
  const origin = "https://stage.example.test";
  const row = {
    object: "instagram",
    active: true,
    callback_url: origin + "/api/webhooks/instagram",
    fields: [{ name: "comments" }, { name: "messages" }],
  };
  for (const [data, expected] of [
    [[row], "active matching both"],
    [[{ ...row, object: "page" }], "missing"],
    [[{ ...row, active: false }], "inactive"],
    [
      [{ ...row, callback_url: row.callback_url + "?private" }],
      "different callback",
    ],
    [[{ ...row, fields: ["messages"] }], "missing comments"],
    [[{ ...row, fields: ["comments"] }], "missing messages"],
    [[{ ...row, fields: [] }], "missing both"],
    [[row, row], "unconfirmed"],
  ] as const) {
    let called = false;
    assert.equal(
      await callbackStatus(
        origin,
        "123",
        "v27.0",
        "secret",
        async (url, init) => {
          called =
            String(url) ===
              "https://graph.facebook.com/v27.0/123/subscriptions" &&
            init?.redirect === "error" &&
            new Headers(init.headers).get("Authorization") ===
              "Bearer 123|secret";
          return Response.json({ data });
        },
      ),
      expected,
    );
    assert.ok(called);
  }
  assert.equal(
    await callbackStatus(origin, "123", "v27.0", "secret", async () => {
      throw Error("sensitive");
    }),
    "unavailable",
  );
});
