import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";
import { z } from "zod";
const grant = z.object({
  user: z.uuid(),
  workspace: z.uuid(),
  piece: z.uuid(),
  sequence: z.number().int().nonnegative(),
  expires: z.number().int(),
});
type Grant = z.infer<typeof grant>;
function key() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw Error("Review signing unavailable");
  return createHmac("sha256", secret).update("client-review-v1").digest();
}
export function issueReview(input: Omit<Grant, "expires">, now = Date.now()) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = grant.parse({ ...input, expires: now + 72 * 3600000 });
  return Buffer.concat([
    iv,
    cipher.update(JSON.stringify(data)),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64url");
}
export function readReview(token: string, now = Date.now()) {
  if (typeof token !== "string" || !/^[-_a-zA-Z0-9]{64,600}$/.test(token))
    return;
  try {
    const bytes = Buffer.from(token, "base64url");
    if (bytes.toString("base64url") !== token) return;
    const cipher = createDecipheriv(
      "aes-256-gcm",
      key(),
      bytes.subarray(0, 12),
    );
    cipher.setAuthTag(bytes.subarray(-16));
    const data = grant.parse(
      JSON.parse(
        Buffer.concat([
          cipher.update(bytes.subarray(12, -16)),
          cipher.final(),
        ]).toString(),
      ),
    );
    if (data.expires > now) return data;
  } catch {
    return;
  }
}
