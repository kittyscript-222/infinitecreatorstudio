import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { sql } from "drizzle-orm";
import {
  adapter,
  mayLogin,
  verifiedGoogleIdentity,
  recordGoogleVerification,
} from "../lib/auth/adapter";
import {
  pool,
  provision,
  redeem,
  scopedDb,
  studios,
  digest,
} from "../lib/db/scoped";
import { planning } from "../lib/db/planning";
import { localBenchmark } from "../scripts/local-benchmark";

const root = new Client({ connectionString: localBenchmark().admin });
const ids: string[] = [];
const host = new URL(process.env.APP_URL!).host;
const auth = adapter(host),
  ops = adapter(process.env.ADMIN_HOST!);
const expires = () => new Date(Date.now() + 600000);
async function account() {
  const a = await provision(randomUUID() + "@example.test", null, new Date());
  ids.push(a.person.id);
  return a;
}
before(async () => {
  await root.connect();
});
after(async () => {
  try {
    await root.query(
      "delete from workspaces where created_by=any($1::uuid[])",
      [ids],
    );
    await root.query("delete from users where id=any($1::uuid[])", [ids]);
  } finally {
    await Promise.all([root.end(), pool.end()]);
  }
});

test("A sign-in link is bound to the address and host and consumed exactly once", async (t) => {
  const identifier = randomUUID() + "@example.test",
    token = randomUUID();
  const link = { identifier, token, expires: expires() };
  t.after(async () => {
    await root.query("delete from verification_tokens where identifier=$1", [
      identifier,
    ]);
  });
  await auth.createVerificationToken!(link);
  const stored = await root.query(
    "select token from verification_tokens where identifier=$1",
    [identifier],
  );
  assert.equal(stored.rows[0].token, digest(host + "|" + token));
  assert.equal(await ops.useVerificationToken!(link), null);
  assert.equal(
    await auth.useVerificationToken!({
      ...link,
      identifier: "other@example.test",
    }),
    null,
  );
  const results = await Promise.all(
    Array.from({ length: 12 }, () => auth.useVerificationToken!(link)),
  );
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await auth.useVerificationToken!(link), null);
});

test("Sessions are hashed, individually revocable and unavailable to disabled users", async () => {
  const { person } = await account();
  const session = {
    userId: person.id,
    sessionToken: randomUUID(),
    expires: expires(),
  };
  assert.equal(await mayLogin(person.email, true, false), false);
  await assert.rejects(
    async () => ops.createSession!(session),
    /Access denied/,
  );
  await auth.createSession!(session);
  const stored = await root.query(
    "select token_hash from sessions where user_id=$1",
    [person.id],
  );
  assert.equal(
    stored.rows[0].token_hash,
    digest(host + "|" + session.sessionToken),
  );
  const other = { ...session, sessionToken: randomUUID() };
  await auth.createSession!(other);
  await auth.deleteSession!(session.sessionToken);
  assert.equal(await auth.getSessionAndUser!(session.sessionToken), null);
  assert.equal(
    (await auth.getSessionAndUser!(other.sessionToken))?.user.id,
    person.id,
  );
  await root.query("update users set disabled=true where id=$1", [person.id]);
  assert.equal(await mayLogin(person.email, false, false), false);
  assert.equal(await auth.getSessionAndUser!(other.sessionToken), null);
  await assert.rejects(
    async () => auth.createSession!(session),
    /Access denied/,
  );
});

test("Expired invitations leave memberships and sessions unchanged", async () => {
  const a = await account(),
    b = await account();
  const token = await scopedDb(a.person.id, a.id).invite(b.person.email);
  const sessionToken = randomUUID();
  await auth.createSession!({
    userId: b.person.id,
    sessionToken,
    expires: expires(),
  });
  await root.query(
    "update invites set expires_at=now()-interval '1 minute' where workspace_id=$1",
    [a.id],
  );
  assert.equal(await redeem(b.person.id, token), false);
  assert.equal((await studios(b.person.id)).length, 1);
  assert.ok(await auth.getSessionAndUser!(sessionToken));
});

test("Concurrent invitation acceptance grants one membership and invalidates prior sessions", async () => {
  const a = await account(),
    b = await account();
  const token = await scopedDb(a.person.id, a.id).invite(b.person.email);
  const sessions = [randomUUID(), randomUUID()];
  for (const sessionToken of sessions)
    await auth.createSession!({
      userId: b.person.id,
      sessionToken,
      expires: expires(),
    });
  const results = await Promise.all(
    Array.from({ length: 12 }, () => redeem(b.person.id, token)),
  );
  assert.equal(results.filter(Boolean).length, 1);
  const memberships = (await studios(b.person.id)).filter((w) => w.id === a.id);
  assert.deepEqual(
    memberships.map((w) => w.role),
    ["member"],
  );
  for (const session of sessions)
    assert.equal(await auth.getSessionAndUser!(session), null);
  const access = scopedDb(b.person.id, a.id);
  assert.equal((await access.profile()).workspaceId, a.id);
  await root.query(
    "delete from memberships where workspace_id=$1 and user_id=$2",
    [a.id, b.person.id],
  );
  await assert.rejects(access.profile(), /Access denied/);
});

test("Transaction rollback clears tenant context before pooled connections are reused", async () => {
  const tenants = await Promise.all(Array.from({ length: 4 }, account));
  await Promise.all(
    Array.from({ length: 40 }, async (_, i) => {
      const a = tenants[i % tenants.length];
      const run = scopedDb(a.person.id, a.id).run(async (tx) => {
        const { rows } = await tx.execute(
          sql`select workspace_id from brand_profiles`,
        );
        assert.deepEqual(
          rows.map((r) => r.workspace_id),
          [a.id],
        );
        if (i % 3 === 0) throw Error("Fixture rollback");
      });
      if (i % 3 === 0) await assert.rejects(run, /Fixture rollback/);
      else await run;
    }),
  );
  const clients = await Promise.all(
    Array.from({ length: 10 }, () => pool.connect()),
  );
  try {
    for (const client of clients) {
      const { rows } = await client.query(
        "select nullif(current_setting('app.workspace_id',true),'') is null and nullif(current_setting('app.user_id',true),'') is null as cleared",
      );
      assert.equal(rows[0].cleared, true);
    }
  } finally {
    for (const client of clients) client.release();
  }
});

test("Concurrent calendar edits have one winner and stale edits preserve it", async () => {
  const a = await account(),
    b = await account();
  const {
    rows: [draft],
  } = await root.query(
    "insert into content_pieces(workspace_id,kind,intent,title,data) values ($1,'carousel','Grow','Fixture','{}') returning id,version",
    [a.id],
  );
  const slots = Array.from(
    { length: 12 },
    (_, i) => new Date(Date.now() + (i + 1) * 3600000),
  );
  const calendar = planning(a.person.id, a.id);
  const results = await Promise.all(
    slots.map((date) =>
      calendar.move(draft.id, draft.version, null, date, "UTC"),
    ),
  );
  assert.equal(results.filter(Boolean).length, 1);
  const saved = slots[results.indexOf(true)];
  assert.equal(
    await calendar.move(draft.id, draft.version + 1, saved, null, "UTC"),
    false,
  );
  assert.equal(
    await planning(b.person.id, b.id).move(
      draft.id,
      draft.version,
      saved,
      null,
      "UTC",
    ),
    false,
  );
  assert.deepEqual((await calendar.backlog())[0].scheduledFor, saved);
});

test("A late completion cannot overwrite a replacement worker's lease or failure state", async (t) => {
  const { runDue, selected } = await import("../lib/db/worker");
  const job = { ...selected("agents")[0], name: randomUUID() };
  t.after(async () => {
    await root.query("delete from worker_schedule where task=$1", [job.name]);
  });
  const replacement = randomUUID();
  await runDue(job, async () => {
    await root.query(
      "update worker_schedule set lease=$2, failures=2 where task=$1",
      [job.name, replacement],
    );
  });
  const {
    rows: [row],
  } = await root.query(
    "select lease,failures,completed from worker_schedule where task=$1",
    [job.name],
  );
  assert.deepEqual(row, { lease: replacement, failures: 2, completed: null });
  await root.query(
    "update worker_schedule set due=now(),expires=now()-interval '1 minute' where task=$1",
    [job.name],
  );
  const claims = await Promise.all(
    Array.from({ length: 8 }, () => runDue(job, async () => {})),
  );
  assert.equal(claims.filter(Boolean).length, 1);
  const {
    rows: [final],
  } = await root.query(
    "select lease,failures,completed from worker_schedule where task=$1",
    [job.name],
  );
  assert.equal(final.lease, null);
  assert.equal(final.failures, 0);
  assert.ok(final.completed);
});

test("removing a beta invite blocks active sessions and subsequent login", async (t) => {
  const { person } = await account();
  const cfg = ["STUDIO_ACCESS", "STUDIO_INVITE_EMAILS"];
  for (const name of cfg) {
    const old = process.env[name];
    t.after(() => {
      if (old === undefined) delete process.env[name];
      else process.env[name] = old;
    });
  }
  process.env.STUDIO_ACCESS = "invite";
  process.env.STUDIO_INVITE_EMAILS = person.email;
  const session = {
    userId: person.id,
    sessionToken: randomUUID(),
    expires: expires(),
  };
  assert.ok(await mayLogin(person.email, false, false));
  await auth.createSession!(session);
  assert.ok(await auth.getSessionAndUser!(session.sessionToken));
  process.env.STUDIO_INVITE_EMAILS = "different@example.test";
  assert.equal(await auth.getSessionAndUser!(session.sessionToken), null);
  assert.equal(await mayLogin(person.email, false, false), false);
  await assert.rejects(
    async () => auth.createSession!({ ...session, sessionToken: randomUUID() }),
    /Access denied/,
  );
});

test("Google verification requires the linked subject and exact verified address and never grants admin", async () => {
  const email = randomUUID() + "@example.test";
  const { person } = await provision(email);
  ids.push(person.id);
  const sub = randomUUID();
  const profile = { sub, email: email.toUpperCase(), email_verified: true };
  const read = () => auth.getUser!(person.id);
  assert.ok(verifiedGoogleIdentity(email, sub, profile));
  assert.ok(!verifiedGoogleIdentity("other@example.test", sub, profile));
  assert.ok(!verifiedGoogleIdentity(email, randomUUID(), profile));
  await recordGoogleVerification(person.id, sub, profile);
  assert.equal((await read())?.emailVerified, null);
  await root.query(
    "INSERT INTO accounts (user_id,provider,provider_account_id) VALUES ($1,'google',$2)",
    [person.id, sub],
  );
  for (const bad of [
    { email_verified: false },
    { email: "other@example.test" },
    { sub: randomUUID() },
  ]) {
    await recordGoogleVerification(person.id, sub, { ...profile, ...bad });
    assert.equal((await read())?.emailVerified, null);
  }
  await recordGoogleVerification(person.id, sub, profile);
  const verified = (await read())?.emailVerified;
  assert.ok(verified);
  await recordGoogleVerification(person.id, sub, profile);
  assert.deepEqual((await read())?.emailVerified, verified);
  assert.equal(await mayLogin(email, true, false), false);
});
