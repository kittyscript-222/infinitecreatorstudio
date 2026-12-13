import { Pool } from "pg";
import { applyMigrations } from "../lib/db/migrate.mjs";
async function run() {
  const connectionString = process.env.DIRECT_DATABASE_URL;
  if (!connectionString) throw Error("Missing DIRECT_DATABASE_URL");
  const pool = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 10000,
  });
  try {
    const count = await applyMigrations(pool);
    console.log("Verified database migrations", count);
  } finally {
    await pool.end();
  }
}
run().catch((error) => {
  const safe = [
    "Missing DIRECT_DATABASE_URL",
    "Migration in progress",
    "Migration history mismatch",
    "Migration history incomplete",
  ];
  console.error(
    safe.includes(error.message)
      ? error.message
      : "Database migration failed. Check the owner connection, schema permissions and migration logs.",
  );
  process.exitCode = 1;
});
