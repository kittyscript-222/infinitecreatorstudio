import { timingSafeEqual, createHash } from "node:crypto";
const digest = (s: string) => createHash("sha256").update(s).digest();
export const empty = (status: number) =>
  new Response(null, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

export function authorizedCron(req: Request) {
  const secret = process.env.CRON_SECRET;
  return !(
    req.method !== "GET" ||
    !secret ||
    secret.length < 32 ||
    process.env.VERCEL_ENV !== "production" ||
    !timingSafeEqual(
      digest(req.headers.get("authorization") ?? ""),
      digest("Bearer " + secret),
    )
  );
}
