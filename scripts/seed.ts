import { db, pool, provision } from "../lib/db/scoped";
import { users } from "../lib/db/schema";
import { eq } from "drizzle-orm";
async function seed() {
  if (
    process.env.LOCAL_MAILBOX !== "true" ||
    new URL(process.env.DATABASE_URL!).hostname !== "127.0.0.1"
  )
    throw Error("Local seed only");
  for (const email of ["mira@example.test", "alex@example.test"]) {
    if (!(await db.select().from(users).where(eq(users.email, email))).length)
      await provision(email);
  }
}
seed().finally(() => pool.end());
