import { pool } from "../lib/db/scoped";
import { schedulerHealthy, selected, workerStatus } from "../lib/db/worker";

async function check() {
  const tasks = selected(process.env.STUDIO_WORKERS);
  if (!schedulerHealthy(tasks, await workerStatus())) throw Error();
}
check()
  .catch(() => {
    console.error("Check enabled jobs and scheduler status");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
