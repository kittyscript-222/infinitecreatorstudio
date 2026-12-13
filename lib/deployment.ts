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
      label: "Credentials for enabled reel AI features",
      ok:
        !(
          env.REEL_SCENE_MATCHING === "true" ||
          env.REEL_TRANSCRIPTION === "true"
        ) || !!env.OPENAI_API_KEY?.trim(),
    },
  ];
}
export function vercelChecks(
  env: Record<string, string | undefined> = process.env,
) {
  return [
    ...runtimeChecks(env),
    {
      label:
        "Supabase session pooler for this Vercel environment with restricted role and verified TLS",
      ok: matchesDeployment(env),
    },
    {
      label: "Stored uploads blocked without a private scanner",
      ok: env.STORED_UPLOADS === "disabled" || env.VERCEL === "1",
    },
    { label: "Explicit registration mode", ok: !!env.STUDIO_ACCESS },
    {
      label: "Scheduled jobs isolated from web runtime",
      ok: !env.STUDIO_WORKERS,
    },
  ];
}
