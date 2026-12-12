import type { Adapter } from "next-auth/adapters";
import { eq, and, sql } from "drizzle-orm";
import { db, digest, provision } from "../db/scoped";
import { users, accounts, sessions, verification } from "../db/schema";
const fields = {
  id: users.id,
  email: users.email,
  emailVerified: users.emailVerified,
  name: users.name,
  image: users.image,
};
export function adapter(host: string): Adapter {
  const hash = (token: string) => digest(host + "|" + token);
  return {
    async createUser(u) {
      return (await provision(u.email, u.name, u.emailVerified)).person;
    },
    async getUser(id) {
      return (
        (await db.select(fields).from(users).where(eq(users.id, id)))[0] ?? null
      );
    },
    async getUserByEmail(email) {
      return (
        (
          await db
            .select(fields)
            .from(users)
            .where(eq(users.email, email.toLowerCase()))
        )[0] ?? null
      );
    },
    async getUserByAccount(a) {
      return (
        (
          await db
            .select(fields)
            .from(users)
            .innerJoin(accounts, eq(accounts.userId, users.id))
            .where(
              and(
                eq(accounts.provider, a.provider),
                eq(accounts.providerAccountId, a.providerAccountId),
              ),
            )
        )[0] ?? null
      );
    },
    async updateUser(u) {
      return (
        await db
          .update(users)
          .set({ name: u.name, image: u.image, emailVerified: u.emailVerified })
          .where(eq(users.id, u.id))
          .returning(fields)
      )[0];
    },
    async linkAccount({ userId, provider, providerAccountId }) {
      await db.insert(accounts).values({ userId, provider, providerAccountId });
    },
    async createSession(s) {
      await db.transaction(async (tx) => {
        const [u] = await tx
          .select()
          .from(users)
          .where(eq(users.id, s.userId))
          .for("update");
        if (!u || u.disabled || (host === process.env.ADMIN_HOST && !u.admin))
          throw Error("Access denied");
        await tx
          .insert(sessions)
          .values({ ...s, sessionToken: hash(s.sessionToken) });
        await tx
          .update(users)
          .set({ lastSeen: new Date() })
          .where(eq(users.id, u.id));
      });
      return s;
    },
    async getSessionAndUser(token) {
      const [row] = await db
        .select({ user: fields, expires: sessions.expires })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(
          and(
            eq(sessions.sessionToken, hash(token)),
            eq(users.disabled, false),
          ),
        );
      return row
        ? {
            user: row.user,
            session: {
              sessionToken: token,
              userId: row.user.id,
              expires: row.expires,
            },
          }
        : null;
    },
    async updateSession(s) {
      const [r] = await db
        .update(sessions)
        .set({ expires: s.expires })
        .where(eq(sessions.sessionToken, hash(s.sessionToken)))
        .returning();
      return r ? { ...r, sessionToken: s.sessionToken } : null;
    },
    async deleteSession(token) {
      await db.delete(sessions).where(eq(sessions.sessionToken, hash(token)));
    },
    async createVerificationToken(v) {
      await db.insert(verification).values({ ...v, token: hash(v.token) });
      return v;
    },
    async useVerificationToken(v) {
      const [r] = await db
        .delete(verification)
        .where(
          and(
            eq(verification.identifier, v.identifier),
            eq(verification.token, hash(v.token)),
          ),
        )
        .returning();
      return r ? { ...v, expires: r.expires } : null;
    },
  };
}
export async function mayLogin(
  email: string,
  admin: boolean,
  request: boolean,
) {
  const addr = email.toLowerCase();
  const [u] = await db
    .select({ disabled: users.disabled, admin: users.admin })
    .from(users)
    .where(eq(users.email, addr));
  if (u?.disabled || (admin && !u?.admin)) return false;
  if (request) {
    const r = await db
      .select()
      .from(verification)
      .where(
        and(
          eq(verification.identifier, addr),
          sql`created_at > now()-interval '15 minutes'`,
        ),
      )
      .limit(5);
    if (r.length >= 5) return false;
  }
  return true;
}
