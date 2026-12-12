import { refreshDue } from "../lib/db/health";
import { pool } from "../lib/db/scoped";
refreshDue()
  .catch(() => {
    console.error("Refresh failed");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
