import { track } from "../lib/trace";
import { refreshDue } from "../lib/db/health";
import { pool } from "../lib/db/scoped";
track("worker.refresh", refreshDue)
  .catch(() => {
    console.error("Refresh failed");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
