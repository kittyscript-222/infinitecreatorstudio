import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { timingSafeEqual, createHash } from "node:crypto";
import { config } from "@/lib/instagram";
import { syncDaily } from "@/lib/db/insights";
import { runDue, selected } from "@/lib/db/worker";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

const digest = (s: string) => createHash("sha256").update(s).digest();
const empty = (status: number) =>
  new Response(null, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

export async function GET(req: Request) {
  return track("api.cron.insights.GET", async () => {
    const secret = process.env.CRON_SECRET;
    if (
      req.method !== "GET" ||
      !secret ||
      secret.length < 32 ||
      process.env.VERCEL_ENV !== "production" ||
      !timingSafeEqual(
        digest(req.headers.get("authorization") ?? ""),
        digest("Bearer " + secret),
      )
    )
      return empty(401);
    if (process.env.INSTAGRAM_INSIGHTS !== "true") return empty(204);
    if (!config()) return empty(503);
    try {
      // Reserve time for the last bounded Graph request and the database write.
      const stopAt = Date.now() + 70_000;
      await runDue(selected("insights")[0], () => syncDaily(stopAt));
      return empty(204);
    } catch (failure) {
      reportFailure("cron.insights", failure);
      return empty(503);
    }
  });
}
