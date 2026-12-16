import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { middleware } from "../middleware";
import { mailWebhookReady, verifiedMailEvent } from "../lib/mail-events";
import { openToken, seal } from "../lib/instagram";
import { receive, stripe } from "../lib/commerce/payments";

// Node runs each test file in its own process. Use only generated credentials.
const studio = "studio.example.test",
  admin = "ops.example.test",
  custom = "shop.creator.test";
Object.assign(process.env, {
  APP_URL: "https://" + studio,
  ADMIN_HOST: admin,
  STOREFRONT_CNAME: "shops.example.test",
  STRIPE_SECRET_KEY: "sk_test_" + randomUUID(),
  STRIPE_ENABLED: "true",
  STRIPE_WEBHOOK_SECRET: "whsec_" + randomUUID(),
  STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_" + randomUUID(),
});

test("Instagram encryption uses fresh nonces and rejects changed data, keys and scopes", () => {
  const key = randomBytes(32),
    value = randomUUID(),
    scope = randomUUID();
  const a = seal(value, key, scope),
    b = seal(value, key, scope);
  assert.notEqual(a, b);
  assert.equal(openToken(a, key, scope), value);
  assert.throws(() => openToken(a, key, randomUUID()));
  assert.throws(() => openToken(a, randomBytes(32), scope));
  for (const offset of [0, 12, 28]) {
    const changed = Buffer.from(a, "base64");
    changed[offset] ^= 1;
    assert.throws(() => openToken(changed.toString("base64"), key, scope));
  }
});

test("Signed mail events enforce freshness and bind the exact message, body and key", () => {
  const key = randomBytes(32),
    secret = "whsec_" + key.toString("base64"),
    raw = Buffer.from('{"type":"email.bounced"}');
  const id = randomUUID();
  function signed(seconds: number) {
    const stamp = String(Math.floor(Date.now() / 1000) + seconds);
    const sig = createHmac("sha256", key)
      .update(id + "." + stamp + ".")
      .update(raw)
      .digest("base64");
    return new Headers({
      "svix-id": id,
      "svix-timestamp": stamp,
      "svix-signature": "v1," + sig,
    });
  }
  const valid = signed(0);
  const env = { RESEND_WEBHOOK_SECRET: secret };
  assert.ok(mailWebhookReady(env));
  assert.ok(
    !mailWebhookReady({
      ...env,
      STRIPE_WEBHOOK_SECRET: secret.replace(/=+$/, ""),
    }),
  );
  assert.ok(
    !mailWebhookReady({ RESEND_WEBHOOK_SECRET: "whsec_" + "=".repeat(32) }),
  );
  assert.ok(!mailWebhookReady({ RESEND_WEBHOOK_SECRET: secret + "=" }));
  const malformed = new Headers(valid);
  malformed.append("svix-signature", "extra");
  assert.equal(verifiedMailEvent(malformed, raw, secret), false);
  malformed.set("svix-signature", "v1,broken " + valid.get("svix-signature"));
  assert.ok(verifiedMailEvent(malformed, raw, secret));
  assert.ok(verifiedMailEvent(valid, raw, secret));
  assert.equal(verifiedMailEvent(valid, Buffer.from("{}"), secret), false);
  assert.equal(
    verifiedMailEvent(
      valid,
      raw,
      "whsec_" + randomBytes(32).toString("base64"),
    ),
    false,
  );
  for (const skew of [-600, 600])
    assert.equal(verifiedMailEvent(signed(skew), raw, secret), false);
  for (const field of ["svix-id", "svix-timestamp", "svix-signature"]) {
    const headers = new Headers(valid);
    headers.delete(field);
    assert.equal(verifiedMailEvent(headers, raw, secret), false);
  }
  valid.set("svix-id", randomUUID());
  assert.equal(verifiedMailEvent(valid, raw, secret), false);
});

function payment(connect: boolean, live = false, signForConnect = connect) {
  const payload = JSON.stringify({
    object: "event",
    id: "evt_fixture",
    livemode: live,
    account: connect ? "acct_fixture" : undefined,
  });
  const signature = stripe()!.webhooks.generateTestHeaderString({
    payload,
    secret: signForConnect
      ? process.env.STRIPE_CONNECT_WEBHOOK_SECRET!
      : process.env.STRIPE_WEBHOOK_SECRET!,
  });
  return new Request("https://" + studio, {
    method: "POST",
    body: payload,
    headers: { "stripe-signature": signature },
  });
}
test("Billing and Connect handlers accept only the intended account scope, key and mode", async () => {
  for (const connect of [false, true]) {
    let calls = 0;
    const handle = async () => {
      calls++;
    };
    for (const request of [
      payment(connect, true),
      payment(connect, false, !connect),
      payment(!connect, false, connect),
    ]) {
      assert.equal((await receive(request, connect, handle)).status, 400);
    }
    assert.equal(calls, 0);
    assert.equal(
      (await receive(payment(connect), connect, handle)).status,
      200,
    );
    assert.equal(calls, 1);
  }
});

test("restricted Stripe keys distinguish live and test events for platform and Connect", async (t) => {
  const key = process.env.STRIPE_SECRET_KEY!;
  t.after(() => {
    process.env.STRIPE_SECRET_KEY = key;
  });
  for (const live of [true, false]) {
    process.env.STRIPE_SECRET_KEY =
      (live ? "rk_live_" : "rk_test_") + randomUUID();
    for (const connect of [false, true]) {
      let handled = 0;
      const handler = async () => {
        handled++;
      };
      assert.equal(
        (await receive(payment(connect, live), connect, handler)).status,
        200,
      );
      assert.equal(
        (await receive(payment(connect, !live), connect, handler)).status,
        400,
      );
      assert.equal(handled, 1);
    }
  }
});
test("Payment delivery signals retry on processing failure and bounds request size", async () => {
  const failed = await receive(payment(false), false, async () => {
    throw Error("Fixture interruption");
  });
  assert.equal(failed.status, 503);
  const large = new Request("https://" + studio, {
    method: "POST",
    body: Buffer.alloc(512001),
  });
  let called = false;
  assert.equal(
    (
      await receive(large, false, async () => {
        called = true;
      })
    ).status,
    413,
  );
  assert.equal(called, false);
});

function page(host: string, path: string, method = "GET") {
  return middleware(
    new NextRequest("https://" + host + path, {
      method,
      headers: {
        host,
        cookie: "fixture=private",
        authorization: "Fixture private",
      },
    }),
  );
}
test("Custom storefronts receive only public context and route to the internal storefront", () => {
  const res = page(custom, "/?source=fixture");
  const url = new URL(res.headers.get("x-middleware-rewrite")!);
  assert.equal(url.pathname, "/domain");
  assert.equal(url.search, "");
  assert.equal(res.headers.get("x-middleware-request-cookie"), null);
  assert.equal(res.headers.get("x-middleware-request-authorization"), null);
  assert.equal(res.headers.get("x-middleware-request-host"), custom);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  for (const path of ["/login", "/overview", "/ops", "/api/auth/session"])
    assert.equal(page(custom, path).status, 404);
  assert.equal(page(custom, "/", "POST").status, 404);
});

test("Studio and operator pages enforce separate routing and HTTPS response policies", () => {
  assert.equal(page(studio, "/ops").status, 404);
  assert.equal(
    new URL(page(admin, "/overview").headers.get("x-middleware-rewrite")!)
      .pathname,
    "/ops",
  );
  for (const host of [studio, admin]) {
    const res = page(host, "/login");
    assert.equal(
      res.headers.get("strict-transport-security"),
      "max-age=31536000",
    );
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    const csp = res.headers.get("content-security-policy")!;
    for (const rule of [
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'none'",
      "'strict-dynamic'",
    ])
      assert.ok(csp.includes(rule));
  }
});

test("Only the isolated AAC worker can compile WebAssembly", () => {
  const path = "/api/aac-worker";
  const policy = page(studio, path).headers.get("Content-Security-Policy");
  assert.equal(
    policy,
    "default-src 'none'; script-src 'wasm-unsafe-eval'; frame-ancestors 'none'",
  );
  for (const [host, url] of [
    [studio, "/reels"],
    [studio, path + "-other"],
    [admin, path],
  ]) {
    const pagePolicy = page(host, url).headers.get("Content-Security-Policy");
    assert.ok(pagePolicy && !pagePolicy.includes("wasm-unsafe-eval"));
  }
  assert.equal(page(custom, path).status, 404);
});

test("Only authenticated cron endpoints accept scheduled GETs at the exact production deployment host", (t) => {
  const host = "studio-release-123.vercel.app";
  for (const [k, v] of Object.entries({
    VERCEL_ENV: "production",
    VERCEL_URL: host,
  })) {
    const old = process.env[k];
    process.env[k] = v;
    t.after(() => {
      if (old === undefined) delete process.env[k];
      else process.env[k] = old;
    });
  }
  assert.equal(page(host, "/performance").status, 404);
  assert.equal(page(host, "/api/cron/other").status, 404);
  for (const path of ["/api/cron/insights", "/api/cron/delivery"]) {
    process.env.VERCEL_ENV = "production";
    assert.equal(page(host, path).headers.get("x-middleware-next"), "1");
    assert.equal(page(host, path, "POST").status, 404);
    assert.equal(page(custom, path).status, 404);
    assert.equal(page("another.vercel.app", path).status, 404);
    process.env.VERCEL_ENV = "preview";
    assert.equal(page(host, path).status, 404);
  }
});
