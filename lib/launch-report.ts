import { databaseAccess } from "./db/runtime";
import { workerStatus } from "./db/worker";
import { storedUploadsDisabled, uploadPolicyReady } from "./scanner";
import { readiness } from "./readiness";
import { providerChecks, publicLaunchChecks } from "./launch";

// Both operator entry points must assess the same commercial requirements.
export async function launchReport(
  full: boolean,
  workers?: Awaited<ReturnType<typeof workerStatus>>,
) {
  const checks = readiness();
  const access = await databaseAccess();
  checks.push(
    {
      label:
        !full && storedUploadsDisabled()
          ? "Stored uploads disabled"
          : "Private file scanner responding",
      ok: (!full || !storedUploadsDisabled()) && (await uploadPolicyReady()),
    },
    {
      label: "Restricted runtime database role and tenant policies",
      ok: access.restricted === true,
    },
    { label: "One active verified platform owner", ok: access.owner === true },
    {
      label: "Migrations and private form permissions",
      ok: access.migrated === true,
    },
  );
  if (full)
    checks.push(
      ...publicLaunchChecks(workers ?? (await workerStatus())),
      ...(await providerChecks()),
    );
  return checks;
}
