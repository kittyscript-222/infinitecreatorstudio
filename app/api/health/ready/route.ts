import { databaseAccess } from "@/lib/db/runtime";
import { scannerHealthy } from "@/lib/scanner";
export const dynamic = "force-dynamic";
let cached: Promise<boolean> | undefined;
let expires = 0;
async function ready() {
  const [access, scan] = await Promise.all([
    databaseAccess(),
    scannerHealthy(),
  ]);
  return !!(
    access.restricted &&
    access.migrated &&
    scan &&
    ((process.env.EMAIL_DOMAIN_VERIFIED === "true" &&
      process.env.EMAIL_FROM &&
      process.env.RESEND_API_KEY) ||
      (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET)) &&
    process.env.LOCAL_MAILBOX !== "true" &&
    !process.env.DIRECT_DATABASE_URL &&
    process.env.APP_URL?.startsWith("https://") &&
    process.env.ADMIN_HOST &&
    process.env.ADMIN_HOST !== new URL(process.env.APP_URL).host &&
    (process.env.AUTH_SECRET?.length ?? 0) >= 32
  );
}
export async function GET() {
  if (!cached || Date.now() >= expires) {
    expires = Date.now() + 5000;
    cached = ready().catch(() => false);
  }
  return new Response(null, {
    status: (await cached) ? 204 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
