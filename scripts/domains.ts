import { track } from "../lib/trace";
import { sql } from "drizzle-orm";
import { db, pool } from "../lib/db/scoped";
import { domains } from "../lib/commerce/domains";
async function main() {
  if (!process.env.STOREFRONT_CNAME) return;
  const { rows } = await db.execute<{ workspace: string; actor: string }>(
    sql`select * from due_domains()`,
  );
  for (let i = 0; i < rows.length; i += 8)
    await Promise.all(
      rows.slice(i, i + 8).map(async (d) => {
        try {
          await domains(d.actor, d.workspace).verify();
        } catch {
          console.warn("Domain verification deferred");
          process.exitCode = 1;
        }
      }),
    );
}
track("worker.domains", main)
  .catch(() => {
    console.error("Domain job failed");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
