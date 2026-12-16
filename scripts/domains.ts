import { track } from "../lib/trace";
import { pool } from "../lib/db/scoped";
import { verifyDomains } from "../lib/db/maintenance";
track("worker.domains", () => verifyDomains())
  .catch(() => {
    console.error("Domain job failed");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
