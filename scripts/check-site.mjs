import { checkSite } from "../lib/site-monitor.mjs";
try {
  const checks = await checkSite(process.env.APP_URL);
  for (const c of checks)
    console.log(
      c.ok ? "PASS" : "FAIL",
      c.label,
      c.code || "unreachable",
      c.ms + "ms",
    );
  if (checks.some((c) => !c.ok)) process.exitCode = 1;
} catch {
  console.error(
    "Set APP_URL to the exact HTTPS studio origin without a trailing slash.",
  );
  process.exitCode = 1;
}
