import { cleanUpload, scannerHealthy } from "../lib/scanner";
import { callbackStatus } from "../lib/instagram-callback";
import { permissionsQuery } from "../lib/db/permissions.mjs";
import { matchesGoogleClient } from "../lib/auth/google-deployment";
import { connectionOptions } from "../lib/db/connection";
import { createHash, X509Certificate } from "node:crypto";
import { writeFile } from "node:fs/promises";
import pg from "pg";
import { vercelChecks } from "../lib/deployment";
import { matchesDeployment } from "../lib/db/targets";

async function checkDatabase() {
  const response = await fetch(
    "https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt",
    { redirect: "error", signal: AbortSignal.timeout(10000) },
  );
  if (!response.ok) throw Error("Certificate unavailable");
  const cert = new X509Certificate(await response.text());
  if (
    !cert.ca ||
    !cert.verify(cert.publicKey) ||
    !/supabase/i.test(cert.subject) ||
    Date.parse(cert.validTo) <= Date.now()
  )
    throw Error("Invalid Supabase CA");
  console.log("Supabase CA SHA256", cert.fingerprint256);
  await writeFile("supabase-ca.crt", cert.toString());
  const client = new pg.Client({
    ...connectionOptions(),
    connectionTimeoutMillis: 10000,
    query_timeout: 10000,
  });
  try {
    await client.connect();
    const {
      rows: [access],
    } = await client.query(permissionsQuery);
    return access?.restricted === true && access?.migrated === true;
  } finally {
    await client.end();
  }
}

async function run() {
  const checks = vercelChecks();
  if (process.env.STORED_UPLOADS === "remote")
    checks.push({
      label: "Signed scanner health check",
      ok:
        (await scannerHealthy()) &&
        (await cleanUpload(Buffer.from("Studio scanner preflight"))),
    });
  if (process.env.VERCEL === "1" && matchesDeployment(process.env)) {
    if (
      process.env.APP_URL ===
        "https://infinitecreatorstudio-staging.vercel.app" &&
      process.env.META_CHECK_CREDENTIALS === "true"
    ) {
      const id = process.env.META_APP_ID,
        secret = process.env.META_APP_SECRET?.trim(),
        version = process.env.META_GRAPH_VERSION;
      if (id && secret && version && /^v\d+\.0$/.test(version)) {
        try {
          const response = await fetch(
            "https://graph.facebook.com/" + version + "/oauth/access_token",
            {
              method: "POST",
              redirect: "error",
              cache: "no-store",
              signal: AbortSignal.timeout(10000),
              body: new URLSearchParams({
                client_id: id,
                client_secret: secret,
                grant_type: "client_credentials",
              }),
            },
          );
          const data = await response.json();
          console.log(
            "Meta staging credential check",
            response.status,
            response.ok &&
              typeof data?.access_token === "string" &&
              data.access_token.length > 0
              ? "accepted"
              : "unconfirmed",
            Number.isSafeInteger(data?.error?.code) ? data.error.code : 0,
          );
        } catch {
          console.log("Meta staging credential check unavailable");
        }
      }
    }
    if (
      process.env.APP_URL ===
        "https://infinitecreatorstudio-staging.vercel.app" &&
      process.env.INSTAGRAM_INBOX === "true"
    ) {
      console.log(
        "Meta staging callback check",
        await callbackStatus(
          process.env.APP_URL,
          process.env.META_APP_ID ?? "",
          process.env.META_GRAPH_VERSION ?? "",
          process.env.META_APP_SECRET?.trim() ?? "",
        ),
      );
    }
    // Compare the public OAuth client ID across deployments without logging credentials.
    const googleId = process.env.AUTH_GOOGLE_ID;
    if (googleId) {
      const fingerprint = createHash("sha256")
        .update(googleId)
        .digest("hex")
        .slice(0, 16);
      console.log("Google OAuth client fingerprint", fingerprint);
      checks.push({
        label: "Google OAuth client matches studio domain",
        ok: matchesGoogleClient(process.env.APP_URL, fingerprint),
      });
    }
    let reason = "role permissions";
    const ok = await checkDatabase().catch((err: unknown) => {
      const code = (err as { code?: string } | null)?.code;
      reason =
        code && /^[A-Z0-9_]{3,48}$/.test(code) ? code : "connection failed";
      return false;
    });
    checks.push({
      label:
        "Supabase connection and restricted application permissions" +
        (ok ? "" : " (" + reason + ")"),
      ok,
    });
  }
  for (const c of checks) console.log(c.ok ? "PASS" : "CHECK", c.label);
  if (checks.some((c) => !c.ok)) process.exitCode = 1;
}
void run();
