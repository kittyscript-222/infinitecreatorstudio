import { track } from "../lib/trace";
import { sql } from "drizzle-orm";
import { db, pool } from "../lib/db/scoped";
import { kitBatch, syncKit } from "../lib/commerce/kit";
async function main() {
  if (process.argv.includes("--retention")) {
    await db.execute(sql`select expire_requests()`);
    return db.execute(sql`select expire_studio_records()`);
  }
  if (process.argv.includes("--followup"))
    return db.execute(sql`select review_quiet_threads()`);
  for (const item of await kitBatch())
    try {
      await syncKit(item);
    } catch {
      console.error("Kit sync deferred");
      process.exitCode = 1;
    }
}
track("worker.lifecycle", main)
  .catch(() => {
    console.error("Maintenance failed");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
