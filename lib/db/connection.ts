import { readFileSync } from "node:fs";
import { join } from "node:path";
import { matchesDeployment } from "./targets";

export function connectionOptions(
  env: Record<string, string | undefined> = process.env,
) {
  if (!env.VERCEL_ENV && !env.VERCEL_TARGET_ENV)
    return { connectionString: env.DATABASE_URL };
  if (!matchesDeployment(env))
    throw Error(
      "Database configuration does not match this Vercel environment",
    );
  // pg replaces explicit TLS settings if sslmode remains in the connection string.
  const url = new URL(env.DATABASE_URL!);
  url.search = "";
  return {
    connectionString: url.href,
    ssl: {
      rejectUnauthorized: true,
      ca: readFileSync(join(process.cwd(), "supabase-ca.crt"), "utf8"),
    },
  };
}
