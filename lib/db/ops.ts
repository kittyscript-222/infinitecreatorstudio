import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "./scoped";
import { audit, users, sessions } from "./schema";
export function customers(
  actor: string,
  host: string,
  search: string,
  page: number,
  change?: { id: string; disabled: boolean },
) {
  if (!host || host !== process.env.ADMIN_HOST) throw Error("Access denied");
  return db.transaction(async (tx) => {
    const [owner] = await tx
      .select()
      .from(users)
      .where(
        and(
          eq(users.id, actor),
          eq(users.admin, true),
          eq(users.disabled, false),
        ),
      )
      .for("share");
    if (!owner) throw Error("Access denied");
    if (change) {
      const [target] = await tx
        .update(users)
        .set({ disabled: change.disabled })
        .where(and(eq(users.id, change.id), eq(users.admin, false)))
        .returning({ id: users.id });
      if (!target) throw Error("Invalid customer");
      if (change.disabled)
        await tx.delete(sessions).where(eq(sessions.userId, target.id));
      await tx.insert(audit).values({
        actor,
        target: target.id,
        action: change.disabled ? "customer.suspend" : "customer.restore",
      });
    }
    await tx.insert(audit).values({ actor, action: "customers.read" });
    const where = and(
      eq(users.admin, false),
      search
        ? sql`position(${search.toLowerCase()} in ${users.email})>0`
        : undefined,
    );
    const rows = await tx
      .select({
        id: users.id,
        email: users.email,
        created: users.createdAt,
        last: users.lastSeen,
        disabled: users.disabled,
      })
      .from(users)
      .where(where)
      .orderBy(desc(users.createdAt), desc(users.id))
      .limit(26)
      .offset(page * 25);
    const [{ total, paused }] = await tx
      .select({
        total: sql<number>`count(*)::int`,
        paused: sql<number>`count(*) filter(where disabled)::int`,
      })
      .from(users)
      .where(where);
    return { rows: rows.slice(0, 25), more: rows.length > 25, total, paused };
  });
}
