import { launchReport } from "../lib/launch-report";
import { pool } from "../lib/db/scoped";
async function run() {
  const checks = await launchReport(process.argv.includes("--public"));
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
