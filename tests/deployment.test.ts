import { checkSite } from "../lib/site-monitor.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { accessPolicy, allowed, loginOptions } from "../lib/auth/access";
import { vercelChecks, poolerReady } from "../lib/deployment";

const env = {
  VERCEL_ENV: "production",
  APP_URL: "https://www.infinitecreatorstudio.io",
  ADMIN_HOST: "admin.infinitecreatorstudio.io",
  STUDIO_ACCESS: "invite",
  STUDIO_INVITE_EMAILS: "Test@example.test, owner@example.test",
  AUTH_SECRET: "synthetic".repeat(5),
  AUTH_GOOGLE_ID: "fixture",
  AUTH_GOOGLE_SECRET: "fixture",
  DATABASE_URL:
    "postgres://studio_app.rqpjxbajjkpjxyruoska:synthetic@aws-0-us-west-1.pooler.supabase.com:5432/postgres?sslmode=verify-full",
  STORED_UPLOADS: "disabled",
};
test("invite access is exact, case insensitive and closed on malformed settings", () => {
  assert.ok(allowed("TEST@example.test", accessPolicy(env)));
  assert.ok(!allowed("test+other@example.test", accessPolicy(env)));
  assert.ok(allowed("any@example.test", accessPolicy({})));
  for (const bad of [
    { STUDIO_ACCESS: "open" },
    { STUDIO_ACCESS: "invites" },
    { STUDIO_INVITE_EMAILS: "" },
    { STUDIO_INVITE_EMAILS: "test@example.test,*" },
  ]) {
    const p = accessPolicy({ ...env, ...bad });
    assert.equal(p.mode, "invalid");
    assert.equal(allowed("test@example.test", p), false);
  }
});
test("serverless checks reject unsafe combinations and never return credentials", () => {
  const good = vercelChecks(env);
  assert.ok(good.every((c) => c.ok));
  assert.doesNotMatch(JSON.stringify(good), /synthetic|example.test|fixture/);
  for (const bad of [
    { ADMIN_HOST: "infinitecreatorstudio.io" },
    { APP_URL: env.APP_URL + "/" },
    { APP_URL: "http://studio.example.test" },
    { LOCAL_MAILBOX: "true" },
    { DIRECT_DATABASE_URL: "owner" },
    { DELIVERY_SECRET: env.AUTH_SECRET },
    { STUDIO_WORKERS: "agents" },
    { REEL_SCENE_MATCHING: "true" },
    { REEL_TRANSCRIPTION: "true" },
    { AUTH_GOOGLE_ID: "" },
    { STORED_UPLOADS: "" },
  ])
    assert.ok(vercelChecks({ ...env, ...bad }).some((c) => !c.ok));
});
test("database preflight verifies the restricted Supabase session URI", () => {
  for (const value of [
    undefined,
    "invalid",
    env.DATABASE_URL.replace("studio_app", "postgres"),
    env.DATABASE_URL.replace("5432", "6543"),
    env.DATABASE_URL.replace("verify-full", "require"),
    env.DATABASE_URL + "&sslmode=disable",
    env.DATABASE_URL.replace("supabase.com", "supabase.com.invalid"),
  ])
    assert.equal(poolerReady(value), false);
});

test("site monitor requires healthy responses, separate admin access and fresh login policies", async () => {
  const origin = "https://studio.example.test";
  let count = 0;
  function simulate(broken: boolean) {
    return async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      assert.equal(init?.redirect, "manual");
      assert.equal(init?.credentials, "omit");
      const status =
        path === "/ops" || path === "/api/publish/media/voice/invalid.mp3"
          ? broken
            ? 200
            : 404
          : path === "/checkout/dan"
            ? broken
              ? 404
              : 200
            : path === "/api/cron/delivery"
              ? broken
                ? 204
                : 401
              : path === "/" && broken
                ? 500
                : [
                      "/login",
                      "/",
                      "/editor",
                      "/carousel",
                      "/prompter",
                      "/privacy",
                      "/data-deletion",
                    ].includes(path)
                  ? 200
                  : broken && path.endsWith("/ready")
                    ? 503
                    : 204;
      return new Response(null, {
        status,
        headers: {
          "strict-transport-security": "max-age=31536000",
          "content-security-policy":
            "script-src 'nonce-secret" +
            (broken ? 0 : ++count) +
            "' 'strict-dynamic'; frame-ancestors 'none'",
          "cache-control": "private, no-store",
        },
      });
    };
  }
  const good = await checkSite(origin, simulate(false));
  assert.ok(good.every((c) => c.ok));
  assert.doesNotMatch(JSON.stringify(good), /secret/);
  const bad = await checkSite(origin, simulate(true));
  assert.deepEqual(
    bad.filter((c) => !c.ok).map((c) => c.label),
    [
      "Readiness",
      "Homepage",
      "Private checkout",
      "Owner route isolated",
      "Invalid recording link rejected",
      "Delivery job protected",
      "Fresh login policy",
    ],
  );
  await assert.rejects(checkSite("http://studio.example.test"));
  await assert.rejects(checkSite(origin + "/private"));
});

test("Vercel checks bind each deployment to its own Supabase project", () => {
  const staging = env.DATABASE_URL.replace(
    "rqpjxbajjkpjxyruoska",
    "wkuxjkcsiymolquqlwvx",
  );
  const passes = (
    VERCEL_ENV?: string,
    DATABASE_URL = env.DATABASE_URL,
    VERCEL_TARGET_ENV?: string,
  ) =>
    vercelChecks({ ...env, VERCEL_ENV, DATABASE_URL, VERCEL_TARGET_ENV }).every(
      (c) => c.ok,
    );
  assert.ok(passes("preview", staging));
  assert.ok(passes("preview", staging, "staging"));
  assert.ok(!passes("production", staging));
  assert.ok(!passes("preview"));
  assert.ok(!passes("preview", env.DATABASE_URL, "production"));
  assert.ok(!passes("preview", staging, "unknown"));
  assert.ok(!passes());
});

test("main deployments of the separate Vercel projects cannot swap databases or hosts", () => {
  const stage = {
    ...env,
    VERCEL_PROJECT_ID: "prj_Z99cSsH6lT51qPcLotVZmqIpe8AG",
    APP_URL: "https://infinitecreatorstudio-staging.vercel.app",
    DATABASE_URL: env.DATABASE_URL.replace(
      "rqpjxbajjkpjxyruoska",
      "wkuxjkcsiymolquqlwvx",
    ),
  };
  const prod = {
    ...env,
    VERCEL_PROJECT_ID: "prj_FioAWe3yC9BnoztCBTpaCAeUMJbd",
  };
  assert.ok(
    vercelChecks({ ...prod, APP_URL: "https://infinitecreatorstudio.io" }).some(
      (c) => !c.ok,
    ),
  );
  for (const [a, b] of [
    [stage, prod],
    [prod, stage],
  ]) {
    assert.ok(vercelChecks(a).every((c) => c.ok));
    for (const bad of [
      { APP_URL: b.APP_URL },
      { DATABASE_URL: b.DATABASE_URL },
      { VERCEL_PROJECT_ID: b.VERCEL_PROJECT_ID },
    ])
      assert.ok(vercelChecks({ ...a, ...bad }).some((c) => !c.ok));
  }
});

test("Google-only login hides unconfigured email links", () => {
  assert.deepEqual(loginOptions(env), {
    google: true,
    email: false,
    local: false,
  });
  assert.equal(loginOptions({ ...env, AUTH_GOOGLE_SECRET: "" }).google, false);
  assert.equal(
    loginOptions({ ...env, LOCAL_MAILBOX: "true", NODE_ENV: "production" })
      .email,
    false,
  );
  assert.ok(
    loginOptions({
      ...env,
      EMAIL_DOMAIN_VERIFIED: "true",
      EMAIL_FROM: "sender@example.com",
      RESEND_API_KEY: "test",
    }).email,
  );
  assert.ok(
    loginOptions({
      APP_URL: "http://localhost:3000",
      LOCAL_MAILBOX: "true",
      NODE_ENV: "development",
    }).email,
  );
});

import { matchesGoogleClient } from "../lib/auth/google-deployment";
test("Google client fingerprints cannot cross studio domains", () => {
  const prod = env.APP_URL,
    stage = "https://infinitecreatorstudio-staging.vercel.app";
  const liveId = "bdb379467cdfb2cc",
    stageId = "6462c1a8319bd0ff";
  assert.ok(matchesGoogleClient(prod, liveId));
  assert.ok(matchesGoogleClient(stage, stageId));
  assert.ok(!matchesGoogleClient(prod, stageId));
  assert.ok(!matchesGoogleClient(stage, liveId));
  assert.ok(!matchesGoogleClient(undefined, liveId));
});

test("Vercel isolates payment modes, callback hosts and provider secrets", () => {
  const staging = {
    ...env,
    APP_URL: "https://infinitecreatorstudio-staging.vercel.app",
    DATABASE_URL: env.DATABASE_URL.replace(
      "rqpjxbajjkpjxyruoska",
      "wkuxjkcsiymolquqlwvx",
    ),
  };
  const settings = {
    ...staging,
    TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 3).toString("base64"),
    INSTAGRAM_REDIRECT_URI: staging.APP_URL + "/api/instagram/callback",
    META_APP_ID: "fixture",
    META_APP_SECRET: "fixture",
    META_GRAPH_VERSION: "v23.0",
    INSTAGRAM_INBOX: "true",
    META_WEBHOOK_VERIFY_TOKEN: "verify-fixture",
    STRIPE_SECRET_KEY: "sk_test_fixture",
    STRIPE_ENABLED: "true",
    STRIPE_WEBHOOK_SECRET: "whsec_fixture",
  };
  assert.ok(vercelChecks(settings).every((c) => c.ok));
  for (const partial of [
    { STRIPE_SECRET_KEY: "sk_live_fixture" },
    { STRIPE_SECRET_KEY: "rk_live_fixture" },
    { STRIPE_WEBHOOK_SECRET: "" },
    { STRIPE_CONNECT_WEBHOOK_SECRET: settings.STRIPE_WEBHOOK_SECRET },
    { TOKEN_ENCRYPTION_KEY: "invalid" },
    { INSTAGRAM_REDIRECT_URI: env.APP_URL + "/api/instagram/callback" },
    { META_WEBHOOK_VERIFY_TOKEN: "" },
    { META_WEBHOOK_VERIFY_TOKEN: env.AUTH_SECRET },
    { INSTAGRAM_PUBLISH: "true" },
    { INSTAGRAM_AUTOMATIC: "true" },
    { INSTAGRAM_PUBLIC_REPLIES: "true" },
  ]) {
    const checks = vercelChecks({ ...settings, ...partial });
    assert.ok(checks.some((c) => !c.ok));
    assert.doesNotMatch(JSON.stringify(checks), /fixture|synthetic/);
  }
});

test("Claude edits and audio transcription require independent opt-in and credentials", () => {
  const scenes = {
    ...env,
    REEL_SCENE_MATCHING: "true",
    ANTHROPIC_API_KEY: "claude-fixture",
  };
  const ready = (config: Record<string, string>) =>
    vercelChecks(config).every((c) => c.ok);
  assert.ok(ready(scenes));
  assert.ok(
    !ready({
      ...scenes,
      ANTHROPIC_API_KEY: " ",
      OPENAI_API_KEY: "audio-fixture",
    }),
  );
  assert.ok(!ready({ ...scenes, REEL_TRANSCRIPTION: "true" }));
  assert.ok(
    ready({
      ...env,
      REEL_TRANSCRIPTION: "true",
      OPENAI_API_KEY: "audio-fixture",
    }),
  );
});

test("hosted access requires explicit registration and live paid launch settings", () => {
  for (const hosted of [
    { NODE_ENV: "production" },
    { VERCEL_ENV: "preview" },
    { APP_URL: env.APP_URL },
  ])
    assert.equal(accessPolicy(hosted).mode, "invalid");
  const live = {
    ...env,
    STUDIO_ACCESS: "open",
    STUDIO_INVITE_EMAILS: "",
    BILLING_REQUIRED: "true",
    STRIPE_ENABLED: "true",
    STRIPE_SECRET_KEY: "rk_live_fixture",
    STRIPE_WEBHOOK_SECRET: "whsec_fixture",
    STRIPE_PRICE_STUDIO_MONTH: "price_studio",
    STRIPE_PRICE_PRO_MONTH: "price_pro",
    STRIPE_PRICE_ELITE_MONTH: "price_elite",
  };
  assert.ok(vercelChecks(live).every((c) => c.ok));
  for (const bad of [
    { STRIPE_SECRET_KEY: "sk_test_fixture" },
    { STRIPE_PRICE_ELITE_MONTH: "price_pro" },
    { STRIPE_PRICE_STUDIO_MONTH: "" },
    { STRIPE_WEBHOOK_SECRET: "" },
    { STRIPE_PRICE_STUDIO_MONTH: "price_bad!" },
    { COMMERCE_EMAIL: "true" },
    { CRON_SECRET: env.AUTH_SECRET },
  ]) {
    assert.ok(vercelChecks({ ...live, ...bad }).some((c) => !c.ok));
  }
});

test("hosted scanner requires a dedicated strong key and an exact HTTPS origin", () => {
  const hosted = {
    ...env,
    STORED_UPLOADS: "remote",
    SCANNER_SECRET: "0123456789abcdef".repeat(4),
    SCANNER_ORIGIN: "https://scan.example.test",
  };
  const ready = (extra: Partial<Record<string, string>>) =>
    vercelChecks({ ...hosted, ...extra }).every((c) => c.ok);
  assert.ok(ready({}));
  for (const SCANNER_SECRET of ["", "short", "a".repeat(64)])
    assert.ok(!ready({ SCANNER_SECRET }));
  assert.ok(!ready({ AUTH_SECRET: hosted.SCANNER_SECRET }));
  assert.ok(!ready({ ANTHROPIC_API_KEY: hosted.SCANNER_SECRET }));
  for (const SCANNER_ORIGIN of [
    "",
    "invalid",
    "http://scan.example.test",
    "https://scan.example.test/",
    "https://user@scan.example.test",
    "https://scan.example.test?bad",
    "https://scan.example.test:8080",
    "https://127.0.0.1",
    env.APP_URL,
    "https://" + env.ADMIN_HOST,
  ]) {
    assert.ok(!ready({ SCANNER_ORIGIN }));
  }
});
