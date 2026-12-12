import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db/scoped";

export async function readLimited(req: Request, max: number) {
  const reader = req.body?.getReader();
  if (!reader) return null;
  const chunks: Buffer[] = [];
  let bytes = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) return Buffer.concat(chunks);
    bytes += value.length;
    if (bytes > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(Buffer.from(value));
  }
}
export function verifiedMailEvent(headers: Headers, raw: Buffer, key: string) {
  const id = headers.get("svix-id"),
    stamp = headers.get("svix-timestamp") || "";
  if (
    !id ||
    !/^\d{10}$/.test(stamp) ||
    Math.abs(Date.now() / 1000 - Number(stamp)) > 300 ||
    !/^whsec_[A-Za-z0-9+/=]+$/.test(key)
  )
    return false;
  const decoded = Buffer.from(key.slice(6), "base64");
  if (decoded.length < 16) return false;
  const expected = createHmac("sha256", decoded)
    .update(id + "." + stamp + ".")
    .update(raw)
    .digest();
  return (headers.get("svix-signature") || "").split(" ").some((part) => {
    if (!part.startsWith("v1,")) return false;
    const candidate = Buffer.from(part.slice(3), "base64");
    return (
      candidate.length === expected.length &&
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
