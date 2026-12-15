import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { authorizedCron, empty } from "@/lib/cron";
import { config } from "@/lib/instagram";
import { syncDaily } from "@/lib/db/insights";
import { runDue, selected } from "@/lib/db/worker";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return track("api.cron.insights.GET", async () => {
    if (!authorizedCron(req)) return empty(401);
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
