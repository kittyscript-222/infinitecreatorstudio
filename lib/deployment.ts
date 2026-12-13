import { sceneKey } from "./scene-config";
import { matchesDeployment } from "./db/targets";
export { poolerReady } from "./db/targets";
import { accessPolicy } from "./auth/access";
import { validHost } from "./hostname";

function hosts(env: Record<string, string | undefined>) {
  try {
    const u = new URL(env.APP_URL!);
    return (
      u.protocol === "https:" &&
      u.origin === env.APP_URL &&
      u.host !== env.ADMIN_HOST &&
      validHost(env.ADMIN_HOST ?? "")
    );
  } catch {
    return false;
  }
}
// These results can be displayed to an operator. Keep all values, including
// connection strings and allowlisted email addresses, out of the labels.
export function runtimeChecks(
  env: Record<string, string | undefined> = process.env,
) {
  const secrets = [
    env.AUTH_SECRET,
    env.DELIVERY_SECRET,
    env.MEDIA_SIGNING_KEY,
    env.TOKEN_ENCRYPTION_KEY,
    env.META_WEBHOOK_VERIFY_TOKEN,
  ].filter(Boolean);
  const policy = accessPolicy(env);
  return [
    { label: "Separate HTTPS studio and admin hosts", ok: hosts(env) },
    {
      label: "Session secret and isolated signing keys",
      ok:
        (env.AUTH_SECRET?.trim().length ?? 0) >= 32 &&
        new Set(secrets).size === secrets.length,
    },
    {
      label: "Local mailbox disabled and login configured",
      ok:
        env.LOCAL_MAILBOX !== "true" &&
        !!(
          (env.EMAIL_DOMAIN_VERIFIED === "true" &&
            env.EMAIL_FROM &&
            env.RESEND_API_KEY) ||
          (env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET)
        ),
    },
    {
      label: "Migration credentials absent from runtime",
      ok: !env.DIRECT_DATABASE_URL,
    },
    {
      label:
        policy.mode === "open" ? "Open registration" : "Invitation-only access",
      ok: policy.mode !== "invalid",
    },
    {
      label: "Claude credentials for enabled scene editing",
      ok: env.REEL_SCENE_MATCHING !== "true" || !!sceneKey(env),
    },
    {
      label: "Credentials for optional audio transcription",
      ok: env.REEL_TRANSCRIPTION !== "true" || !!env.OPENAI_API_KEY?.trim(),
    },
  ];
}
export function vercelChecks(
  env: Record<string, string | undefined> = process.env,
) {
  const instagram = [
    "INSIGHTS",
    "PUBLISH",
    "INBOX",
    "SEND",
    "AUTOMATIC",
    "PUBLIC_REPLIES",
  ].some((feature) => env["INSTAGRAM_" + feature] === "true");
  const inbox = env.INSTAGRAM_INBOX === "true";
  const send = env.INSTAGRAM_SEND === "true";
  const automatic = env.INSTAGRAM_AUTOMATIC === "true";
  const staging = env.APP_URL !== "https://www.infinitecreatorstudio.io";
  return [
    ...runtimeChecks(env),
    {
      label: "Integration keys and Instagram callback match this deployment",
      ok:
        (!env.INSTAGRAM_REDIRECT_URI ||
          env.INSTAGRAM_REDIRECT_URI ===
            env.APP_URL + "/api/instagram/callback") &&
        (!env.TOKEN_ENCRYPTION_KEY ||
          /^[A-Za-z0-9+/]{43}=$/.test(env.TOKEN_ENCRYPTION_KEY)) &&
        [env.DELIVERY_SECRET, env.MEDIA_SIGNING_KEY].every(
          (key) => !key || key.length >= 32,
        ),
    },
    {
      label: "Unified Login configuration uses numeric Meta identifiers",
      ok:
        !env.META_LOGIN_CONFIG_ID ||
        (/^\d{1,32}$/.test(env.META_LOGIN_CONFIG_ID) &&
          /^\d{1,32}$/.test(env.META_APP_ID ?? "")),
    },
    {
      label: "Enabled Instagram features have their required configuration",
      ok:
        !instagram ||
        !!(
          env.META_APP_ID &&
          env.META_APP_SECRET &&
          /^v[0-9]+[.]0$/.test(env.META_GRAPH_VERSION ?? "") &&
          env.INSTAGRAM_REDIRECT_URI &&
          env.TOKEN_ENCRYPTION_KEY &&
          (!inbox || env.META_WEBHOOK_VERIFY_TOKEN) &&
          (!send || inbox) &&
          (!automatic ||
            (send && env.ANTHROPIC_API_KEY && env.ANTHROPIC_MODEL)) &&
          (env.INSTAGRAM_PUBLIC_REPLIES !== "true" || automatic) &&
          (env.INSTAGRAM_PUBLISH !== "true" || env.MEDIA_SIGNING_KEY)
        ),
    },
    {
      label: "Stripe credentials match the environment and enabled webhooks",
      ok:
        (!staging ||
          !env.STRIPE_SECRET_KEY ||
          /^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY)) &&
        (env.STRIPE_ENABLED !== "true" ||
          !!(
            env.STRIPE_SECRET_KEY &&
            /^(sk|rk)_(test|live)_/.test(env.STRIPE_SECRET_KEY) &&
            (env.STRIPE_WEBHOOK_SECRET || env.STRIPE_CONNECT_WEBHOOK_SECRET) &&
            env.STRIPE_WEBHOOK_SECRET !== env.STRIPE_CONNECT_WEBHOOK_SECRET
          )),
    },
    {
      label:
        "Supabase session pooler for this Vercel environment with restricted role and verified TLS",
      ok: matchesDeployment(env),
    },
    {
      label:
        "Original file storage disabled and canvas rendering restricted to invited workspaces",
      ok:
        env.STORED_UPLOADS === "disabled" ||
        (env.STORED_UPLOADS === "canvas" &&
          accessPolicy(env).mode === "invite"),
    },
    { label: "Explicit registration mode", ok: !!env.STUDIO_ACCESS },
    {
      label: "Scheduled jobs isolated from web runtime",
      ok: !env.STUDIO_WORKERS,
    },
  ];
}
