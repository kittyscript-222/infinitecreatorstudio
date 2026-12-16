import pg from "pg";
import { z } from "zod";
import { accessPolicy, allowed } from "../lib/auth/access";

class SetupError extends Error {}
async function grant() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !z.email().max(254).safeParse(email).success)
    throw new SetupError("Supply your verified account email");
  if (!process.env.DIRECT_DATABASE_URL)
    throw new SetupError("Set the migration owner connection in this job only");
  if (
    (process.env.STUDIO_ACCESS || process.env.STUDIO_INVITE_EMAILS) &&
    !allowed(email, accessPolicy())
  )
    throw new SetupError(
      "This account cannot sign in under the configured registration policy",
    );
  const c = new pg.Client({
    connectionString: process.env.DIRECT_DATABASE_URL,
    connectionTimeoutMillis: 10000,
  });
  await c.connect();
  try {
    await c.query("BEGIN");
    await c.query("SET LOCAL lock_timeout='5s'");
    await c.query("LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE");
    const {
      rows: [u],
    } = await c.query(
      "SELECT id,is_platform_admin FROM users WHERE email=$1 AND email_verified IS NOT NULL AND NOT disabled FOR UPDATE",
      [email],
    );
    if (!u) throw new SetupError("Sign in with a verified account first");
    if (
      (
        await c.query(
          "select id from users where is_platform_admin and id<>$1",
          [u.id],
        )
      ).rowCount
    )
      throw new SetupError("Owner already assigned");
    if (!u.is_platform_admin) {
      await c.query("UPDATE users SET is_platform_admin=true WHERE id=$1", [
        u.id,
      ]);
      await c.query("DELETE FROM sessions WHERE user_id=$1", [u.id]);
      await c.query(
        "INSERT INTO audit_log(actor,action) VALUES ($1,'owner.grant')",
        [u.id],
      );
    }
    await c.query("COMMIT");
    console.log(
      u.is_platform_admin
        ? "Owner already provisioned. Sessions unchanged."
        : "Owner provisioned. Sign in again on the protected admin host.",
    );
  } catch (error) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await c.end();
  }
}
grant().catch((error) => {
  console.error(
    error instanceof SetupError
      ? error.message
      : "Provisioning failed. Check the database connection, permissions and lock availability.",
  );
  process.exitCode = 1;
});
