import { reportFailure } from "../failures";
import { connectionOptions } from "./connection";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { and, eq, sql, gt, isNull } from "drizzle-orm";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { memberships, profiles, workspaces, invites, sessions } from "./schema";
const cache = globalThis as typeof globalThis & { studioPool?: Pool };
export const pool = (cache.studioPool ??= new Pool({
  ...connectionOptions(),
  max: process.env.VERCEL === "1" ? 3 : 10,
  connectionTimeoutMillis: 5000,
  statement_timeout: 8000,
}));
// pg emits idle connection errors outside the transaction promise.
if (!pool.listenerCount("error"))
  pool.on("error", (error) => {
    reportFailure("database.idle", error);
  });
export const db = drizzle(pool);
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export async function identify(tx: Tx, userId: string, workspaceId = "") {
  await tx.execute(
    sql`SELECT set_config('app.user_id',${userId},true),set_config('app.workspace_id',${workspaceId},true)`,
  );
}
export function provision(
  email: string,
  name: string | null = null,
  verified: Date | null = null,
) {
  return db.transaction((tx) => provisionIn(tx, email, name, verified));
}
export async function provisionIn(
  tx: Tx,
  email: string,
  name: string | null,
  verified: Date | null,
) {
  const {
    rows: [person],
  } = await tx.execute<{
    id: string;
    email: string;
    name: string | null;
    image: string | null;
    emailVerified: Date | null;
  }>(
    sql`INSERT INTO users(email,name,email_verified) VALUES (${email.toLowerCase()},${name},${verified}) RETURNING id,email,name,avatar_url AS image,email_verified AS "emailVerified"`,
  );
  const id = randomUUID();
  await identify(tx, person.id, id);
  await tx
    .insert(workspaces)
    .values({ id, createdBy: person.id, slug: id, name: "My studio" });
  await tx
    .insert(memberships)
    .values({ workspaceId: id, userId: person.id, role: "owner" });
  await tx.insert(profiles).values({ workspaceId: id });
  return { person, id };
}
export function studios(userId: string) {
  return db.transaction(async (tx) => {
    await identify(tx, userId);
    return tx
      .select({
        id: workspaces.id,
        name: workspaces.name,
        role: memberships.role,
      })
      .from(memberships)
      .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
      .where(eq(memberships.userId, userId))
      .orderBy(workspaces.createdAt);
  });
}
export function scopedDb(userId: string, workspaceId: string) {
  const run = <T>(fn: (tx: Tx, role: string) => Promise<T>) =>
    db.transaction(async (tx) => {
      await identify(tx, userId, workspaceId);
      const [m] = await tx
        .select()
        .from(memberships)
        .where(
          and(
            eq(memberships.userId, userId),
            eq(memberships.workspaceId, workspaceId),
          ),
        );
      if (!m) throw Error("Access denied");
      return fn(tx, m.role);
    });
  return {
    run,
    profile: () =>
      run(
        async (tx) =>
          (
            await tx
              .select()
              .from(profiles)
              .where(eq(profiles.workspaceId, workspaceId))
          )[0],
      ),
    invite: (email: string) =>
      run(async (tx, role) => {
        if (role === "member") throw Error("Access denied");
        const token = randomBytes(32).toString("hex");
        await tx.insert(invites).values({
          workspaceId,
          email: email.toLowerCase(),
          tokenHash: digest(token),
          expiresAt: new Date(Date.now() + 86400000),
        });
        return token;
      }),
  };
}
export function redeem(userId: string, token: string) {
  return db.transaction(async (tx) => {
    await identify(tx, userId);
    const hash = digest(token);
    await tx.execute(sql`SELECT set_config('app.invite',${hash},true)`);
    const [inv] = await tx
      .select()
      .from(invites)
      .where(
        and(
          eq(invites.tokenHash, hash),
          isNull(invites.acceptedAt),
          gt(invites.expiresAt, new Date()),
        ),
      )
      .for("update");
    if (!inv) return false;
    await tx
      .insert(memberships)
      .values({ userId, workspaceId: inv.workspaceId, role: inv.role })
      .onConflictDoNothing();
    await tx
      .update(invites)
      .set({ acceptedAt: new Date() })
      .where(eq(invites.id, inv.id));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    return true;
  });
}
