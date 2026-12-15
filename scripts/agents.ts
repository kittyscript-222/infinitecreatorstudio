import { track } from "../lib/trace";
import { syncDaily } from "../lib/db/insights";
import { claim, runJob } from "../lib/db/automation";
import { pool } from "../lib/db/scoped";
async function main() {
  if (process.argv.includes("--sync")) return syncDaily();
  const batch = await claim();
  await Promise.all(
    batch.map(async (job) => {
      try {
        await runJob(job);
      } catch {
        console.warn("Agent job deferred");
        process.exitCode = 1;
      }
    }),
  );
}
track("worker.agents", main)
  .catch(() => {
    console.error("Worker failed");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
