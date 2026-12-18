import { inbox } from "../lib/db/inbox";
import { audienceIdeas } from "../lib/post-ideas";
import { productionLoad } from "../lib/db/agency";
import {
  issuePasswordLink,
  passwordSession,
  setPassword,
} from "../lib/auth/password";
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

test("Code-only sign-in derives the address from the host-bound database record", async (t) => {
  const link = {
    identifier: randomUUID() + "@example.test",
    token: randomUUID(),
    expires: expires(),
  };
  t.after(async () => {
    await root.query("delete from verification_tokens where identifier=$1", [
      link.identifier,
    ]);
  });
  await auth.createVerificationToken!(link);
  // Auth.js passes undefined when the callback deliberately omits the email.
  const lookup = { token: link.token } as { token: string; identifier: string };
  assert.equal(await ops.useVerificationToken!(lookup), null);
  const winners = await Promise.all(
    Array.from({ length: 6 }, () => auth.useVerificationToken!(lookup)),
  );
  assert.deepEqual(winners.filter(Boolean), [link]);
  assert.equal(await auth.useVerificationToken!(lookup), null);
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
  await assert.rejects(
    runDue(job, async () => {
      await root.query(
        "update worker_schedule set lease=$2, failures=2 where task=$1",
        [job.name, replacement],
      );
    }),
    /Worker lease lost/,
  );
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

test("Home and calendar include older plans beyond the picker limit and isolate accounts", async () => {
  const a = await account(),
    b = await account(),
    brand = randomUUID(),
    other = randomUUID();
  const db = planning(a.person.id, a.id);
  const now = new Date("2032-01-30T09:00Z");
  const {
    rows: [first],
  } = await root.query(
    `insert into content_pieces (workspace_id,kind,intent,title,data,scheduled_for,updated_at) values ($1,'carousel','Grow','First',jsonb_build_object('brandId',$2::text),'2032-01-30T10:00Z','2021-01-01') returning id`,
    [a.id, brand],
  );
  await root.query(
    `insert into content_pieces(workspace_id,kind,intent,title,data,scheduled_for,archived)
 select $1,'reel','Brand','Fixture '||n,jsonb_build_object('brandId',case when n=504 then $3::text else $2::text end),
 case when n>505 then null when n=503 then '2032-03-01'::timestamptz else '2032-02-01T12:00Z'::timestamptz end,n=505
 from generate_series(1,510) n`,
    [a.id, brand, other],
  );
  const [load] = await productionLoad(a.person.id, a.id, [brand], now);
  assert.equal(load.deadline?.id, first.id);
  assert.equal(load.deadline?.title, "First");
  assert.equal(load.pending, 503);
  assert.deepEqual(await productionLoad(b.person.id, b.id, [brand], now), []);
  const backlog = await db.backlog(brand);
  assert.equal(backlog.length, 500);
  assert.ok(!backlog.some((r) => r.id === first.id));
  const summary = await db.dashboard(now, brand);
  assert.equal(summary.total, 509);
  assert.equal(summary.planned, 504);
  assert.equal(summary.drafts.length, 3);
  assert.equal(
    summary.week.find((d) => d.date === "2032-01-30")?.first,
    first.id,
  );
  assert.equal(summary.week.find((d) => d.date === "2032-02-01")?.n, 502);
  const ids = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await db.monthPage("2032-02", brand, cursor);
    assert.ok(page.rows.length <= 250);
    for (const item of page.rows) ids.add(item.id);
    cursor = page.after;
  } while (cursor);
  assert.equal(ids.size, 504);
  assert.ok(ids.has(first.id));
  assert.equal((await db.monthPage("2032-02", other)).rows.length, 1);
  assert.equal(
    (await planning(b.person.id, b.id).monthPage("2032-02")).rows.length,
    0,
  );
  await assert.rejects(
    planning(b.person.id, a.id).monthPage("2032-02"),
    /Access denied/,
  );
});

test("Concurrent planner requests check conflicts under the workspace lock and require acknowledgement", async () => {
  const a = await account(),
    db = planning(a.person.id, a.id);
  const { rows } = await root.query(
    "insert into content_pieces(workspace_id,kind,intent,title,data) select $1,'carousel','Grow','Test','{}' from generate_series(1,3) returning id",
    [a.id],
  );
  const when = new Date("2031-03-01T10:00Z");
  const outcomes = await Promise.all(
    rows
      .slice(0, 2)
      .map((r) => db.move(r.id, 1, null, when, "UTC", undefined, [])),
  );
  const winner = outcomes.indexOf(true),
    loser = outcomes.indexOf("overlap");
  assert.ok(winner >= 0 && loser >= 0);
  assert.equal(
    await db.move(rows[loser].id, 1, null, when, "UTC", undefined, [
      rows[winner].id,
    ]),
    true,
  );
  assert.equal(
    await db.move(rows[2].id, 1, null, when, "UTC", undefined, [
      rows[winner].id,
    ]),
    "overlap",
  );
  assert.equal(
    await db.move(
      rows[2].id,
      1,
      null,
      new Date(+when + 900000),
      "UTC",
      undefined,
      [],
    ),
    true,
  );
});

import { reportQuery } from "../lib/report-query";
import { rankPosts } from "../lib/performance";
test("Analytics ranks the whole account before filtering or paging archived results", async () => {
  const a = await account(),
    db = planning(a.person.id, a.id);
  const accountId = randomUUID();
  await root.query(
    `insert into post_results(workspace_id,external,title,platform,format,intent,published,reach,likes,comments,saves,shares)
 select $1, 'recorded:'||$2::text||':'||i, 'Lesson '||i||'%','TikTok','Reel','Brand','2025-01-01 23:59:59+00'::timestamptz+i*interval '1 day',1000,i,0,0,0 from generate_series(0,205) i`,
    [a.id, accountId],
  );
  const first = await db.performance(reportQuery({}), accountId);
  assert.equal(first.rows.length, 200);
  assert.equal(first.rows[0].position, 1);
  const last = await db.performance(reportQuery({ batch: "999" }), accountId);
  assert.equal(last.rows.length, 6);
  assert.equal(last.batch, 2);
  const filtered = await db.performance(
    reportQuery({
      q: "LESSON 1%",
      channel: "TikTok",
      goal: "Brand",
      format: "Reel",
      from: "2025-01-02",
      to: "2025-01-02",
    }),
    accountId,
  );
  assert.equal(filtered.matched, 1);
  const [post] = filtered.rows;
  assert.equal(post.position, 205);
  assert.equal(post.id, last.rows[4].id);
  assert.equal(rankPosts([post], filtered.benchmark).ranked[0].score, 1);
  assert.equal((await db.stats(accountId, post.id))[0].id, post.id);
  assert.equal(
    (await db.performance(reportQuery({}), randomUUID())).benchmark.count,
    0,
  );
  assert.equal(
    (await db.performance(reportQuery({ goal: "Sell" }), accountId)).matched,
    0,
  );
  assert.equal(
    (
      await db.performance(
        reportQuery({ from: "2025-03-01", to: "2025-01-01" }),
        accountId,
      )
    ).matched,
    0,
  );
  const recent = await db.performance(
    reportQuery({ days: "7", sort: "recent" }, Date.parse("2025-07-26T00:00Z")),
    accountId,
  );
  assert.equal(recent.rows.length, 7);
  assert.equal(recent.previous.length, 7);
});

test("Analytics keeps pending metrics and duplicate CSV posts out of the benchmark", async () => {
  const a = await account(),
    db = planning(a.person.id, a.id);
  const accountId = randomUUID();
  await root.query(
    `insert into post_results(workspace_id,source_connection,external,title,platform,format,intent,published,reach,likes,comments,saves,shares,supplemented)
 select $1,$2,ref,ref,'Instagram','Reel','Grow',now(),100,10,0,0,0,ref='ig:12' from unnest($3::text[]) ref`,
    [
      a.id,
      accountId,
      [
        "ig:10",
        "ig:11",
        "ig:12",
        "recorded:" + accountId + ":csv:ig:10",
        "recorded:" + accountId + ":csv:ig:13",
      ],
    ],
  );
  const data = await db.performance(
    reportQuery({ sort: "savesRate" }),
    accountId,
    ["ig:11", "ig:12", "ig:13"],
  );
  assert.deepEqual(data.covered, new Set(["ig:12", "ig:13"]));
  assert.equal(data.benchmark.count, 3);
  assert.equal(data.benchmark.likes, 30);
  assert.deepEqual(data.rows.map((p) => p.external).sort(), [
    "ig:10",
    "ig:12",
    "recorded:" + accountId + ":csv:ig:13",
  ]);
  assert.ok(data.rows.every((p) => p.position === 1));
});

test("Password setup is host-bound, single-use, and respects owner access and suspension", async () => {
  const { person } = await account();
  const email = person.email,
    username = "studio-" + randomUUID().slice(0, 10),
    password = randomUUID();
  const token = await issuePasswordLink(host, email);
  const setup = (domain: string) =>
    setPassword(domain, email, username, password, { token });
  assert.equal(await setup(process.env.ADMIN_HOST!), false);
  assert.deepEqual((await Promise.all([setup(host), setup(host)])).sort(), [
    false,
    true,
  ]);
  assert.equal(
    await passwordSession(process.env.ADMIN_HOST!, username, password),
    null,
  );
  const session = await passwordSession(host, username, password);
  assert.ok(session);
  assert.equal(
    (await auth.getSessionAndUser!(session.token))?.user.id,
    person.id,
  );
  assert.equal(await ops.getSessionAndUser!(session.token), null);
  await root.query("update users set disabled=true where id=$1", [person.id]);
  assert.equal(await passwordSession(host, email, password), null);
});

test("Setup provisions only after verification and username collisions preserve the link", async () => {
  const email = randomUUID() + "@example.test",
    password = randomUUID(),
    username = "unique-" + randomUUID().slice(0, 10);
  const proof = { token: await issuePasswordLink(host, email) };
  assert.equal(await auth.getUserByEmail!(email), null);
  assert.ok(await setPassword(host, email, username, password, proof));
  const user = await auth.getUserByEmail!(email);
  assert.ok(user?.emailVerified);
  ids.push(user.id);
  assert.equal((await studios(user.id)).length, 1);
  const { person } = await account();
  const other = { token: await issuePasswordLink(host, person.email) };
  await assert.rejects(
    setPassword(host, person.email, username, password, other),
  );
  assert.ok(
    await setPassword(host, person.email, username + "2", password, other),
  );
  const { rows } = await root.query(
    "select password_hash from login_credentials where user_id=any($1::uuid[])",
    [[user.id, person.id]],
  );
  assert.equal(rows.length, 2);
  assert.ok(rows.every((row) => !row.password_hash.includes(password)));
  assert.notEqual(rows[0].password_hash, rows[1].password_hash);
});

test("Staging setup needs a recent Google session belonging to the same user", async () => {
  const { person } = await account();
  const username = "stage-" + randomUUID().slice(0, 10),
    password = randomUUID();
  const proof = { googleSession: "google." + randomUUID() };
  const setup = () =>
    setPassword(host, person.email, username, password, proof);
  assert.equal(await setup(), false);
  await auth.createSession!({
    sessionToken: proof.googleSession,
    userId: person.id,
    expires: expires(),
  });
  assert.equal(
    await setPassword(host, person.email, username, password, {
      googleSession: "unverified",
    }),
    false,
  );
  await root.query(
    "update sessions set created_at=now()-interval '11 minutes' where user_id=$1",
    [person.id],
  );
  assert.equal(await setup(), false);
  await root.query("update sessions set created_at=now() where user_id=$1", [
    person.id,
  ]);
  assert.ok(await setup());
  assert.equal(await auth.getSessionAndUser!(proof.googleSession), null);
});

test("Only repeated inbound themes in the selected client can inspire a draft", async () => {
  const a = await account(),
    other = await account(),
    brand = randomUUID(),
    second = randomUUID();
  for (let i = 0; i < 6; i++) {
    const {
      rows: [lead],
    } = await root.query(
      `insert into inbox_leads(workspace_id,connection,sender,handle,last_inbound,blocked) values ($1,$2,$3,'private',now(),$4) returning id`,
      [a.id, i === 5 ? second : brand, randomUUID(), i === 4],
    );
    for (let j = 0; j < 2; j++)
      await root.query(
        `insert into inbox_messages(workspace_id,lead,event,channel,body,remote,sent,state) values($1,$2,$3,'DM',$4,$5,now(),$6)`,
        [
          a.id,
          lead.id,
          randomUUID(),
          i === 1 ? "private pricing and timeline" : "private budget question",
          randomUUID(),
          i === 3 ? "sent" : "inbound",
        ],
      );
  }
  const result = await inbox(a.person.id, a.id, brand).questionCounts();
  const expanded = await inbox(a.person.id, a.id, brand).questionCounts(true);
  assert.equal(expanded?.price, 3);
  assert.equal(expanded?.help, 0);
  assert.deepEqual(result, { price: 3, timing: 1, fit: 0 });
  assert.equal(audienceIdeas(result).length, 1);
  assert.ok(!JSON.stringify(audienceIdeas(result)).includes("private"));
  assert.equal(await inbox(a.person.id, a.id).questionCounts(), undefined);
  assert.deepEqual(
    audienceIdeas(
      await inbox(other.person.id, other.id, brand).questionCounts(),
    ),
    [],
  );
});
