import test from "node:test";
import assert from "node:assert/strict";
import { inspectPermissions } from "../lib/instagram-permissions";

const config = { client_id: "111", version: "v27.0", secret: "test-secret" };
const token = "fb:123:test-token";
const fixture = (data: object) => async () =>
  Response.json({ data: { app_id: "111", is_valid: true, ...data } });

test("permission check keeps the app secret and account token out of URLs and results", async () => {
  let request: Request | undefined;
  const result = await inspectPermissions(
    config,
    token,
    "123",
    ["insights", "comments", "messages"],
    async (url, init) => {
      request = new Request(url, init);
      return fixture({
        scopes: [
          "instagram_business_manage_messages",
          "instagram_content_publish",
          "unrelated",
        ],
        granular_scopes: [
          { scope: "instagram_manage_comments", target_ids: ["123"] },
        ],
      })();
    },
  );
  assert.equal(request?.url, "https://graph.facebook.com/v27.0/debug_token");
  assert.equal(request?.method, "POST");
  assert.equal(request?.redirect, "error");
  assert.equal(request?.cache, "no-store");
  assert.equal(request?.headers.get("authorization"), "Bearer 111|test-secret");
  assert.equal((await request?.formData())?.get("input_token"), "test-token");
  assert.deepEqual(result, {
    insights: "missing",
    messages: "listed",
    comments: "listed",
  });
});
test("unconfirmed targets and omitted scope lists do not imply denial or access", async () => {
  assert.deepEqual(
    await inspectPermissions(
      config,
      token,
      "123",
      ["insights", "publishing"],
      fixture({
        granular_scopes: [
          { scope: "instagram_manage_insights", target_ids: ["777"] },
        ],
      }),
    ),
    { insights: "unknown", publishing: "unknown" },
  );
  assert.deepEqual(
    await inspectPermissions(
      config,
      token,
      "123",
      ["messages"],
      fixture({
        scopes: ["instagram_manage_messages"],
        granular_scopes: [
          { scope: "instagram_manage_messages", target_ids: ["777"] },
        ],
      }),
    ),
    { messages: "unknown" },
  );
});
test("wrong app, revoked grants, provider throttling and wrong accounts fail safely", async () => {
  for (const data of [{ app_id: "222" }, { is_valid: false }])
    assert.equal(
      await inspectPermissions(
        config,
        token,
        "123",
        ["insights"],
        fixture(data),
      ),
      "expired",
    );
  assert.equal(
    await inspectPermissions(
      config,
      token,
      "123",
      ["insights"],
      async () => new Response(null, { status: 429 }),
    ),
    "limit",
  );
  let calls = 0;
  for (const [value, expected] of [
    [token, "unknown"],
    ["direct-token", "direct"],
  ]) {
    assert.equal(
      await inspectPermissions(config, value, "999", ["insights"], async () => {
        calls++;
        return fixture({})();
      }),
      expected,
    );
  }
  assert.equal(calls, 0);
});
