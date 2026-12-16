import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db/scoped";

// Buffer.from silently skips invalid base64 characters. Validate before decoding.
function decode(value: string) {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  const bytes = Buffer.from(value, "base64");
  const canonical = bytes.toString("base64");
  return value === canonical || value === canonical.replace(/=+$/, "")
    ? bytes
    : null;
}
function signingKey(key: string) {
  const decoded = key.startsWith("whsec_") ? decode(key.slice(6)) : null;
  return decoded && decoded.length >= 16 ? decoded : null;
}
export function mailWebhookReady(
  env: Record<string, string | undefined> = process.env,
) {
  const key = signingKey(env.RESEND_WEBHOOK_SECRET ?? "");
  if (!key) return false;
  return ![
    env.STRIPE_WEBHOOK_SECRET,
    env.STRIPE_CONNECT_WEBHOOK_SECRET,
    env.DELIVERY_SECRET,
  ].some((value) => value && signingKey(value)?.equals(key));
}
export function verifiedMailEvent(headers: Headers, raw: Buffer, key: string) {
  const id = headers.get("svix-id"),
    stamp = headers.get("svix-timestamp") || "";
  if (
    !id ||
    !/^\d{10}$/.test(stamp) ||
    Math.abs(Date.now() / 1000 - Number(stamp)) > 300
  )
    return false;
  const decoded = signingKey(key);
  if (!decoded) return false;
  const expected = createHmac("sha256", decoded)
    .update(id + "." + stamp + ".")
    .update(raw)
    .digest();
  return (headers.get("svix-signature") || "").split(" ").some((part) => {
    if (!part.startsWith("v1,")) return false;
    const candidate = decode(part.slice(3));
    return (
      candidate?.length === expected.length &&
      timingSafeEqual(candidate, expected)
    );
  });
}
export async function suppress(raw: Buffer) {
  const data = JSON.parse(raw.toString());
  if (!["email.bounced", "email.complained"].includes(data.type)) return;
  const { email_id, to } = z
    .object({
      email_id: z.string().min(1).max(200),
      to: z.array(z.email()).length(1),
    })
    .parse(data.data);
  await db.execute(
    sql`select suppress_delivery(${email_id},${to[0].toLowerCase()},${data.type.split(".")[1]})`,
  );
}
