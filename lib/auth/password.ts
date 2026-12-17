import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { db, digest, provisionIn } from "../db/scoped";
import { loginCredentials, sessions, users, verification } from "../db/schema";
import { allowed } from "./access";

// Version the work factor so stored credentials remain verifiable after upgrades.
const version = "scrypt-32768-8-3";
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password.normalize("NFC"),
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}
async function encode(password: string) {
  const salt = randomBytes(16).toString("hex");
  return [version, salt, (await derive(password, salt)).toString("hex")].join(
    "$",
  );
}
async function matches(password: string, stored?: string) {
  const [scheme, salt, hash] = (stored ?? "").split("$");
  // Do the same expensive work when an identifier is unknown.
  const actual = await derive(password, salt || "0".repeat(32));
  const expected = Buffer.from(hash || "0".repeat(128), "hex");
  return (
    expected.length === actual.length &&
    timingSafeEqual(expected, actual) &&
    scheme === version
  );
}

export const sessionName = (secure: boolean) =>
  (secure ? "__Secure-" : "") + "authjs.session-token";
export const sessionSeconds = (admin: boolean) => (admin ? 3600 : 2592000);

export async function passwordSession(
  host: string,
  identifier: string,
  password: string,
) {
  const admin = host === process.env.ADMIN_HOST;
  const [candidate] = await db
    .select({
      id: users.id,
      hash: loginCredentials.passwordHash,
    })
    .from(loginCredentials)
    .innerJoin(users, eq(users.id, loginCredentials.userId))
    .where(
      identifier.includes("@")
        ? eq(users.email, identifier)
        : eq(loginCredentials.username, identifier),
    );
  if (!(await matches(password, candidate?.hash)) || !candidate) return null;

  return db.transaction(async (tx) => {
    // Re-check under the same row lock used by reset and suspension. A password
    // that changed during verification must never issue a new session.
    const [user] = await tx
      .select()
      .from(users)
      .where(eq(users.id, candidate.id))
      .for("update");
    if (
      !user?.emailVerified ||
      user.disabled ||
      !allowed(user.email) ||
      (admin && !user.admin)
    )
      return null;
    const [valid] = await tx
      .select({ id: loginCredentials.userId })
      .from(loginCredentials)
      .where(
        and(
          eq(loginCredentials.userId, user.id),
          eq(loginCredentials.passwordHash, candidate.hash),
        ),
      );
    if (!valid) return null;
    const token = randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + sessionSeconds(admin) * 1000);
    await tx.insert(sessions).values({
      userId: user.id,
      sessionToken: digest(host + "|" + token),
      expires,
    });
    await tx
      .update(users)
      .set({ lastSeen: new Date() })
      .where(eq(users.id, user.id));
    return { token, expires };
  });
}

const resetHash = (host: string, token: string) =>
  digest("password-v1|" + host + "|" + token);
export async function issuePasswordLink(host: string, email: string) {
  const token = randomBytes(32).toString("hex");
  await db.insert(verification).values({
    identifier: email,
    token: resetHash(host, token),
    expires: new Date(Date.now() + 900000),
  });
  return token;
}
export type Proof = { token: string } | { googleSession: string };
export async function setPassword(
  host: string,
  email: string,
  username: string,
  password: string,
  proof: Proof,
) {
  const admin = host === process.env.ADMIN_HOST;
  if (!allowed(email)) return false;
  const validLink =
    "token" in proof
      ? and(
          eq(verification.identifier, email),
          eq(verification.token, resetHash(host, proof.token)),
          gt(verification.expires, sql`clock_timestamp()`),
        )
      : undefined;
  if (validLink) {
    const [valid] = await db
      .select({ id: verification.id })
      .from(verification)
      .where(validLink);
    if (!valid) return false;
  } else if (
    !("googleSession" in proof) ||
    !proof.googleSession.startsWith("google.")
  )
    return false;
  const passwordHash = await encode(password);
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${"password:" + email},0))`,
    );
    const [existing] = await tx
      .select()
      .from(users)
      .where(eq(users.email, email))
      .for("update");
    if (existing?.disabled || (admin && !existing?.admin)) return false;
    if ("googleSession" in proof) {
      if (!existing?.emailVerified) return false;
      const [verified] = await tx
        .select({ id: sessions.id })
        .from(sessions)
        .where(
          and(
            eq(sessions.userId, existing.id),
            eq(sessions.sessionToken, digest(host + "|" + proof.googleSession)),
            gt(sessions.expires, sql`now()`),
            gt(sessions.createdAt, sql`now() - interval '10 minutes'`),
          ),
        )
        .for("update");
      if (!verified) return false;
    } else {
      if (!validLink) return false;
      const [used] = await tx
        .delete(verification)
        .where(validLink)
        .returning({ id: verification.id });
      if (!used) return false;
    }
    const user =
      existing ?? (await provisionIn(tx, email, null, new Date())).person;
    await tx
      .insert(loginCredentials)
      .values({ userId: user.id, username, passwordHash })
      .onConflictDoUpdate({
        target: loginCredentials.userId,
        set: { username, passwordHash, changedAt: new Date() },
      });
    if (!user.emailVerified)
      await tx
        .update(users)
        .set({ emailVerified: new Date() })
        .where(eq(users.id, user.id));
    await tx.delete(verification).where(eq(verification.identifier, email));
    await tx.delete(sessions).where(eq(sessions.userId, user.id));
    return true;
  });
}
