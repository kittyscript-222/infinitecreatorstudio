import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "./scoped";
const limits = {
  studioAsk: [60, 300],
  clientReview: [60, 600],
  director: [12, 600],
  feedback: [20, 600],
  feedbackVote: [60, 600],
  instagramInbox: [12, 600],
  instagramPermissions: [6, 600],
  instagramCheck: [6, 600],
  login: [5, 900],
  password: [10, 900],
  passwordClient: [40, 300],
  passwordTotal: [240, 60],
  studioLogin: [120, 60],
  adminLogin: [20, 60],
  image: [60, 600],
  document: [25, 600],
  video: [12, 600],
  scene: [8, 3600],
  sceneTotal: [100, 3600],
  transcription: [8, 3600],
  transcriptionTotal: [100, 3600],
  privacy: [5, 900],
  privacyTotal: [60, 60],
  waitlist: [5, 900],
  waitlistTotal: [120, 60],
  checkout: [120, 60],
  privatePaymentCheck: [12, 300],
  privateCheckout: [5, 900],
  privateCheckoutTotal: [25, 900],
} as const;
export async function reserve(kind: keyof typeof limits, identity: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || !identity) return false;
  const [quota, seconds] = limits[kind];
  const key = createHmac("sha256", secret)
    .update(JSON.stringify(["quota", kind, identity]))
    .digest("hex");
  return (
    await db.execute<{ ok: boolean }>(
      sql`select reserve_request(${key},${quota},${seconds}) as ok`,
    )
  ).rows[0].ok;
}
