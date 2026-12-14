import test from "node:test";
import assert from "node:assert/strict";
import { authorize, exchange } from "../lib/instagram";
const c = {
  client_id: "111",
  loginConfig: "222",
  version: "v27.0",
  secret: "secret-fixture",
  key: Buffer.alloc(32),
  redirect_uri: "https://staging.example.test/api/instagram/callback",
};
test("Unified Login matches the Meta configuration and carries only the fresh workspace state", () => {
  const state = "a".repeat(64);
  const url = new URL(authorize(c, state));
  assert.equal(
    url.origin + url.pathname,
    "https://www.facebook.com/dialog/oauth",
  );
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    client_id: "111",
    config_id: "222",
    display: "popup",
    override_default_response_type: "true",
    redirect_uri: c.redirect_uri,
    response_type: "code",
    state,
    prompt: "login",
  });
  assert.notEqual(authorize(c, "b".repeat(64)), url.href);
  assert.equal(
    new URL(authorize({ ...c, loginConfig: undefined }, state)).host,
    "www.instagram.com",
  );
});
test("Unified Login exchanges a short code server-side and verifies a professional profile", async () => {
  let step = 0;
  const account = await exchange(c, "code-fixture", async (url, init) => {
    step++;
    assert.equal(init?.redirect, "error");
    assert.equal(init?.cache, "no-store");
    if (step === 3) {
      assert.equal(new URL(String(url)).hostname, "graph.instagram.com");
      assert.equal(
        new Headers(init?.headers).get("authorization"),
        "Bearer long",
      );
      return Response.json({
        user_id: "123",
        username: "writer",
        account_type: "CREATOR",
      });
    }
    assert.equal(url, "https://graph.facebook.com/v27.0/oauth/access_token");
    assert.equal(init?.method, "POST");
    const params = init?.body as URLSearchParams;
    assert.equal(params.get("client_secret"), c.secret);
    if (step === 1) {
      assert.equal(params.get("code"), "code-fixture");
      assert.equal(params.get("redirect_uri"), c.redirect_uri);
      return Response.json({ access_token: "short", expires_in: 3600 });
    }
    assert.equal(params.get("fb_exchange_token"), "short");
    return Response.json({ access_token: "long", expires_in: 5000000 });
  });
  assert.equal(account.account, "123");
  assert.equal(account.token, "long");
});
test("Unified Login rejects unverified identities and hides provider errors", async () => {
  await assert.rejects(
    exchange(c, "code", async () => {
      throw Error("credential");
    }),
    /^Error: exchange$/,
  );
  for (const profile of [
    { id: "123", name: "facebook user" },
    { user_id: "123", username: "writer", account_type: "PERSONAL" },
  ]) {
    const responses = [{ access_token: "long", expires_in: 5000000 }, profile];
    await assert.rejects(
      exchange(c, "code", async () => Response.json(responses.shift())),
      profile.account_type ? /personal/ : /profile/,
    );
  }
});

const profile = { user_id: "123", username: "writer", account_type: "CREATOR" };
test("Business grants without an explicit expiry keep the one-hour limit if inspection is unavailable", async () => {
  for (const expires_in of [undefined, 0, null, "0"]) {
    const before = Date.now();
    let calls = 0;
    const result = await exchange(c, "fixture", async (url) => {
      calls++;
      if (calls === 1)
        return Response.json({ access_token: "business", expires_in });
      if (calls === 2) {
        assert.match(String(url), /debug_token$/);
        return new Response(null, { status: 503 });
      }
      assert.equal(new URL(String(url)).hostname, "graph.instagram.com");
      return Response.json(profile);
    });
    assert.equal(calls, 3);
    assert.ok(
      result.expires.getTime() >= before + 3600000 &&
        result.expires.getTime() <= Date.now() + 3600000,
    );
  }
});
test("Optional extension failure preserves the verified original grant and lifetime", async () => {
  const responses = [
    Response.json({ access_token: "initial", expires_in: "1200" }),
    new Response(null, { status: 400 }),
    Response.json(profile),
  ];
  const before = Date.now();
  const result = await exchange(c, "fixture", async () => responses.shift()!);
  assert.equal(result.token, "initial");
  assert.ok(
    result.expires.getTime() >= before + 1200000 &&
      result.expires.getTime() <= Date.now() + 1200000,
  );
});
test("Provider rejection diagnostics expose only numeric error fields", async () => {
  await assert.rejects(
    exchange(c, "fixture", async () =>
      Response.json(
        { error: { message: "private", code: 100, error_subcode: 36008 } },
        { status: 400 },
      ),
    ),
    (e: Error) => {
      assert.deepEqual(JSON.parse(JSON.stringify(e)), {
        status: 400,
        providerCode: 100,
        subcode: 36008,
      });
      assert.equal(e.message, "exchange");
      return true;
    },
  );
  await assert.rejects(
    exchange(c, "fixture", async () => Response.json({ access_token: "" })),
    /token_response/,
  );
});

test("Unified Login honors verified grant and earlier data access expirations", async () => {
  const now = Math.floor(Date.now() / 1000);
  for (const [expires_at, data_access_expires_at, expected] of [
    [now + 700000, now + 80000, now + 80000],
    [now + 45000, 0, now + 45000],
  ]) {
    const body = [
      { access_token: "private" },
      {
        data: {
          app_id: c.client_id,
          is_valid: true,
          expires_at,
          data_access_expires_at,
        },
      },
      profile,
    ];
    const result = await exchange(c, "code", async () =>
      Response.json(body.shift()),
    );
    assert.equal(result.expires.getTime(), expected * 1000);
  }
});
