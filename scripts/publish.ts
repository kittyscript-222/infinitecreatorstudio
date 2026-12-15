import { track } from "../lib/trace";
import { due, processJob } from "../lib/db/releases";
import { pool } from "../lib/db/scoped";
import { enabled } from "../lib/publication";
async function main() {
  if (!enabled()) {
    console.log("Instagram publishing disabled");
    return;
  }
  const jobs = await due();
  async function worker() {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      try {
        await processJob(j);
      } catch {
        console.error("Release worker failed");
        process.exitCode = 1;
      }
    }
  }
  await Promise.all(Array.from({ length: 3 }, worker));
}
track("worker.publish", main)
  .catch(() => {
    console.error("Could not run publishing worker");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
