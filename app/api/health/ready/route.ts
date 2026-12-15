import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { runtimeChecks } from "@/lib/deployment";
import { databaseAccess } from "@/lib/db/runtime";
import { uploadPolicyReady } from "@/lib/scanner";
export const dynamic = "force-dynamic";
let cached: Promise<boolean> | undefined;
let expires = 0;
async function ready() {
  const [access, scan] = await Promise.all([
    databaseAccess(),
    uploadPolicyReady(),
  ]);
  const ok =
    access.restricted &&
    access.migrated &&
    scan &&
    runtimeChecks().every((c) => c.ok);
  if (!ok) reportFailure("health.unavailable", undefined);
  return ok;
}
export async function GET() {
  return track("api.health.ready.GET", async () => {
    if (!cached || Date.now() >= expires) {
      expires = Date.now() + 5000;
      cached = ready().catch((failure: unknown) => {
        reportFailure("health.ready", failure);
        return false;
      });
    }
    return new Response(null, {
      status: (await cached) ? 204 : 503,
      headers: { "Cache-Control": "no-store" },
    });
  });
}
