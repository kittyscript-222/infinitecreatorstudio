import { z } from "zod";

type Access = { mode: "open" | "invite" | "invalid"; emails: Set<string> };

// A malformed invite list must never open registration.
export function accessPolicy(
  env: Record<string, string | undefined> = process.env,
): Access {
  const emails = new Set<string>();
  // Only local development may omit the registration decision.
  const hosted =
    env.NODE_ENV === "production" ||
    !!env.VERCEL_ENV ||
    env.APP_URL?.startsWith("https://");
  const mode = env.STUDIO_ACCESS ?? (hosted ? "invalid" : "open");
  const list = env.STUDIO_INVITE_EMAILS?.trim();
  if (mode === "open" && !list) return { mode, emails };
  if (mode !== "invite" || !list) return { mode: "invalid", emails };
  for (const item of list.split(",")) {
    const addr = item.trim().toLowerCase();
    if (!z.email().max(254).safeParse(addr).success)
      return { mode: "invalid", emails: new Set() };
    emails.add(addr);
  }
  return { mode, emails };
}
export function allowed(email: string, policy = accessPolicy()) {
  return (
    policy.mode === "open" ||
    (policy.mode === "invite" && policy.emails.has(email.toLowerCase()))
  );
}

export function loginOptions(
  env: Record<string, string | undefined> = process.env,
) {
  const local =
    env.LOCAL_MAILBOX === "true" &&
    env.NODE_ENV === "development" &&
    new URL(env.APP_URL!).hostname === "localhost";
  return {
    local,
    email:
      local ||
      !!(
        env.EMAIL_DOMAIN_VERIFIED === "true" &&
        env.EMAIL_FROM &&
        env.RESEND_API_KEY
      ),
    google: !!(env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET),
  };
}
