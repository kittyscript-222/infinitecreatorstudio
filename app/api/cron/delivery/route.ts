import { maintenance } from "@/lib/db/maintenance";
import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { authorizedCron, empty } from "@/lib/cron";
import { runDue, selected } from "@/lib/db/worker";
import { deliveryReady, dueMail, dispatch } from "@/lib/commerce/mail";
import { claim, runJob } from "@/lib/db/automation";
import { live } from "@/lib/db/inbox";
import { enabled } from "@/lib/publication";
import { due, processJob } from "@/lib/db/releases";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  return track("api.cron.delivery.GET", async () => {
    if (!authorizedCron(req)) return empty(401);
    const stop = Date.now() + 90000;
    const tasks = maintenance(stop);
    if (deliveryReady())
      tasks.push(
        runDue(selected("mail")[0], async () => {
          let failed = false;
          for (const item of await dueMail()) {
            if (Date.now() >= stop) break;
            if ((await dispatch(item)) === false) failed = true;
          }
          if (failed) throw Error("Mail deferred");
        }),
      );
    if (enabled())
      tasks.push(
        runDue(selected("publish")[0], async () => {
          const queue = await due();
          const results = await Promise.allSettled(
            Array.from({ length: 3 }, async () => {
              while (Date.now() < stop) {
                const job = queue.shift();
                if (!job) return;
                await processJob(job);
              }
            }),
          );
          if (results.some((r) => r.status === "rejected"))
            throw Error("Publication deferred");
        }),
      );
    if (live() && process.env.INSTAGRAM_AUTOMATIC === "true")
      tasks.push(
        runDue(selected("agents")[0], async () => {
          const results = await Promise.allSettled(
            (await claim()).map((job) => runJob(job)),
          );
          if (results.some((r) => r.status === "rejected"))
            throw Error("Replies deferred");
        }),
      );
    const results = await Promise.allSettled(tasks);
    for (const result of results)
      if (result.status === "rejected")
        reportFailure("cron.delivery", result.reason);
    return empty(results.some((r) => r.status === "rejected") ? 503 : 204);
  });
}
