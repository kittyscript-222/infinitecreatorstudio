import test from "node:test";
import assert from "node:assert/strict";
import { resolveInstagram, ProfileLookupError } from "../lib/instagram-assets";
import { captions, subscribe, inboxSubscription } from "../lib/instagram";
const config = {
  client_id: "111",
  secret: "secret",
  loginConfig: "222",
  version: "v27.0",
  redirect_uri: "https://example.test",
  key: Buffer.alloc(32),
};
const asset = { id: "345", username: "studio" };
const denied = () =>
  Response.json(
    { error: { code: 100, message: "sensitive" } },
    { status: 400 },
  );
const grant = (ids: string[]) =>
  Response.json({
    data: {
      is_valid: true,
      app_id: "111",
      granular_scopes: [{ scope: "instagram_basic", target_ids: ids }],
    },
  });
test("Unified Login resolves one selected target and uses its asset ID for imports and subscription", async () => {
  const result = await resolveInstagram(
    config,
    "private",
    async (url, init) => {
      const u = new URL(String(url));
      assert.doesNotMatch(u.href, /secret|private/);
      assert.equal(init?.redirect, "error");
      if (u.hostname === "graph.instagram.com") return denied();
      if (u.pathname.endsWith("/debug_token")) {
        assert.equal(init?.method, "POST");
        assert.equal(
          (init.body as URLSearchParams).get("input_token"),
          "private",
        );
        return grant(["345"]);
      }
      assert.equal(u.pathname, "/v27.0/345");
      return Response.json(asset);
    },
  );
  assert.equal(result.account, "345");
  const send: typeof fetch = async (url, init) => {
    assert.match(
      String(url),
      /^https:\/\/graph\.facebook\.com\/v27\.0\/345\/(media|subscribed_apps)/,
    );
    assert.equal(
      new Headers(init?.headers).get("Authorization"),
      "Bearer private",
    );
    return Response.json(
      init?.method === "POST"
        ? { success: true }
        : { data: [{ caption: "First" }] },
    );
  };
  assert.equal(await captions(config, result.token, send), "First");
  assert.ok(
    (await subscribe(config, result.token, result.account, send)).success,
  );
});
test("Business assignment and Page lookup ignore unrelated Facebook profile IDs", async () => {
  for (const rows of [
    [{ data: [asset] }],
    [{ data: [] }, { data: [{ id: "99", instagram_business_account: asset }] }],
  ]) {
    const result = await resolveInstagram(config, "private", async (url) => {
      if (
        String(url).includes("instagram.com") ||
        String(url).includes("debug_token")
      )
        return denied();
      return Response.json(rows.shift());
    });
    assert.equal(result.handle, "studio");
    assert.equal(result.account, "345");
  }
});
test("Ambiguous grants and unrelated or unverified assets fail closed", async () => {
  for (const response of [
    grant(["345", "456"]),
    Response.json({ data: [asset, { ...asset, id: "456" }] }),
    Response.json({ data: [asset], paging: { next: "https://example.test" } }),
  ]) {
    await assert.rejects(
      resolveInstagram(config, "private", async (url) =>
        String(url).includes("instagram.com") ||
        (String(url).includes("debug_token") &&
          Array.isArray((await response.clone().json()).data))
          ? denied()
          : response.clone(),
      ),
      /multiple/,
    );
  }
  await assert.rejects(
    resolveInstagram(config, "private", async () => denied()),
    (e: Error) =>
      e instanceof ProfileLookupError &&
      e.diagnostic === "100-100-100-100-100-100",
  );
});
test("Instagram can return an identity without the optional account type field", async () => {
  let count = 0;
  const result = await resolveInstagram(config, "private", async () =>
    ++count === 1
      ? denied()
      : Response.json({ user_id: "345", username: "studio" }),
  );
  assert.equal(result.token, "private");
  assert.equal(result.account, "345");
});

test("Rechecks require a valid app grant with a verified lifetime and matching asset", async () => {
  for (const data of [
    { is_valid: false },
    { app_id: "999" },
    { expires_at: 1 },
    { data_access_expires_at: 1 },
    { expires_at: null },
    { expires_at: "invalid" },
    { expires_at: 0, type: "USER", data_access_expires_at: 2500000000 },
    { granular_scopes: [{ scope: "instagram_basic", target_ids: ["999"] }] },
  ]) {
    await assert.rejects(
      resolveInstagram(
        config,
        "private",
        async (url) =>
          String(url).includes("debug_token")
            ? Response.json({
                data: {
                  app_id: "111",
                  is_valid: true,
                  type: "SYSTEM_USER",
                  expires_at: 0,
                  ...data,
                },
              })
            : Response.json({ user_id: "345", username: "studio" }),
        "recheck",
      ),
      /invalid_grant/,
    );
  }
});

test("Subscription checks only read the current app's fields on the correct Graph host", async () => {
  const other = { id: "222", subscribed_fields: ["messages", "comments"] };
  const app = (...fields: string[]) => ({
    id: config.client_id,
    subscribed_fields: fields,
  });
  for (const [response, expected] of [
    [{ data: [other] }, "missing"],
    [{ data: [other, app("messages")] }, "dm"],
    [{ data: [app("comments")] }, "comment"],
    [{ data: [app("comments", "messages")] }, "both"],
    [{ data: [app("mentions")] }, "missing"],
    [{ data: [{ id: config.client_id }] }, "unknown"],
    [
      { data: [other], paging: { next: "https://untrusted.invalid/" } },
      "unknown",
    ],
  ] as const) {
    for (const token of ["private", "fb:345:private"]) {
      let calls = 0;
      const result = await inboxSubscription(
        config,
        token,
        "345",
        async (url, init) => {
          calls++;
          assert.equal(init?.method, "GET");
          assert.equal(init?.redirect, "error");
          assert.equal(init?.cache, "no-store");
          assert.equal(
            String(url),
            "https://graph." +
              (token.startsWith("fb:") ? "facebook" : "instagram") +
              ".com/v27.0/345/subscribed_apps",
          );
          assert.equal(
            new Headers(init.headers).get("Authorization"),
            "Bearer private",
          );
          return Response.json(response);
        },
      );
      assert.equal(result, expected);
      assert.equal(calls, 1);
    }
  }
});
test("Subscription actions reject other assets and unconfirmed responses", async () => {
  for (const fn of [subscribe, inboxSubscription]) {
    let calls = 0;
    await assert.rejects(
      fn(config, "fb:345:private", "346", async () => {
        calls++;
        return denied();
      }),
      /Invalid Instagram account/,
    );
    assert.equal(calls, 0);
    await assert.rejects(
      fn(config, "private", "345", async () => denied()),
      /Instagram request failed/,
    );
    await assert.rejects(
      fn(config, "private", "345", async () =>
        Response.json({ success: false }),
      ),
    );
  }
});
