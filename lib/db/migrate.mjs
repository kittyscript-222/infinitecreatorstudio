import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";

const config = { migrationsFolder: "drizzle" };
// A direct connection or session pooler keeps this lock on the same backend.
export async function applyMigrations(pool) {
  const client = await pool.connect();
  let held = false;
  try {
    const lock = await client.query(
      "select pg_try_advisory_lock(74512, 26001) as held",
    );
    held = lock.rows[0].held;
    if (!held) throw Error("Migration in progress");
    const expected = readMigrationFiles(config);
    async function verify() {
      const { rows } = await client.query(
        "select hash, created_at from drizzle.__drizzle_migrations order by id",
      );
      if (
        rows.some(
          (row, i) =>
            row.hash !== expected[i]?.hash ||
            Number(row.created_at) !== expected[i].folderMillis,
        )
      )
        throw Error("Migration history mismatch");
      return rows.length;
    }
    const { rows } = await client.query(
      "select to_regclass('drizzle.__drizzle_migrations') as journal",
    );
    if (rows[0].journal) await verify();
    await migrate(drizzle(client), config);
    if ((await verify()) !== expected.length)
      throw Error("Migration history incomplete");
    return expected.length;
  } finally {
    try {
      if (held) await client.query("select pg_advisory_unlock(74512, 26001)");
    } finally {
      client.release(true);
    }
  }
}
