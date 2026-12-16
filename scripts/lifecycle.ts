import { track } from "../lib/trace";
import { sql } from "drizzle-orm";
import { db, pool } from "../lib/db/scoped";
import { followUp, syncAudience } from "../lib/db/maintenance";
async function main() {
  if (process.argv.includes("--retention")) {
    await db.execute(sql`select expire_requests()`);
    return db.execute(sql`select expire_studio_records()`);
  }
  if (process.argv.includes("--followup")) return followUp();
  return syncAudience();
}
track("worker.lifecycle", main)
  .catch(() => {
    console.error("Maintenance failed");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
