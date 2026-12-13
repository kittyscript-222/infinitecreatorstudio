import { databaseAccess } from "../lib/db/runtime";
import { scannerHealthy } from "../lib/scanner";
import { readiness } from "../lib/readiness";
import { pool } from "../lib/db/scoped";
async function run() {
  const checks = readiness();
  const access = await databaseAccess();
  checks.push({
    label: "Upload scanner responding",
    ok: await scannerHealthy(),
  });
  checks.push(
    {
      label: "Restricted runtime database role and tenant policies",
      ok: access.restricted,
    },
    { label: "One active verified platform owner", ok: access.owner },
    { label: "Inbox and worker migrations", ok: access.migrated },
    {
      label: "Migration credentials absent from runtime",
      ok: !process.env.DIRECT_DATABASE_URL,
    },
  );
  for (const c of checks) console.log(c.ok ? "PASS" : "CHECK", c.label);
  if (checks.some((c) => !c.ok)) process.exitCode = 1;
}
run()
  .catch(() => {
    console.error(
      "Readiness inspection failed. Check database access and migrations.",
    );
    process.exitCode = 1;
  })
  .finally(() => pool.end());
