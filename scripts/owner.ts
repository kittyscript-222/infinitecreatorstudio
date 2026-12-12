import pg from "pg";
async function grant() {
  const email = process.argv[2]?.toLowerCase();
  if (!email) throw Error("Supply your verified account email");
  const c = new pg.Client({
    connectionString: process.env.DIRECT_DATABASE_URL,
  });
  await c.connect();
  try {
    await c.query("BEGIN");
    await c.query("LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE");
    const {
      rows: [u],
    } = await c.query(
      "SELECT id FROM users WHERE email=$1 AND email_verified IS NOT NULL AND NOT disabled",
      [email],
    );
    if (!u) throw Error("Sign in by email first");
    if (
      (
        await c.query(
          "select id from users where is_platform_admin and id<>$1",
          [u.id],
        )
      ).rowCount
    )
      throw Error("Owner already assigned");
    await c.query("UPDATE users SET is_platform_admin=true WHERE id=$1", [
      u.id,
    ]);
    await c.query("DELETE FROM sessions WHERE user_id=$1", [u.id]);
    await c.query(
      "INSERT INTO audit_log(actor,action) VALUES ($1,'owner.grant')",
      [u.id],
    );
    await c.query("COMMIT");
  } finally {
    await c.end();
  }
}
grant();
