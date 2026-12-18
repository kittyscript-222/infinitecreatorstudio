// Use a private temporary socket. Never read deployment connection strings.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import pg from "pg";
import { permissionsQuery } from "../lib/db/permissions.mjs";
import { applyMigrations } from "../lib/db/migrate.mjs";

const dir = mkdtempSync("/tmp/studio-pg-");
const bin = resolve("node_modules/@embedded-postgres/linux-x64/native/bin");
const config = { host: dir, port: 5432, database: "postgres" };
const admin = new pg.Pool({ ...config, user: "postgres", max: 1 });
const runtime = new pg.Pool({ ...config, user: "studio_app" });
const client = new pg.Pool({ ...config, user: "anon" });
let running = false;
try {
  execFileSync(bin + "/initdb", [
    "-D",
    dir,
    "-U",
    "postgres",
    "--auth-local=trust",
    "--auth-host=reject",
    "--locale=C",
    "-E",
    "UTF8",
  ]);
  execFileSync(bin + "/pg_ctl", [
    "-D",
    dir,
    "-l",
    dir + "/server.log",
    "-o",
    "-h '' -k " + dir + " -p 5432",
    "-w",
    "start",
  ]);
  running = true;
  await admin.query(`
 CREATE ROLE anon LOGIN;
 CREATE ROLE authenticated;
 CREATE ROLE service_role BYPASSRLS;
 GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;
 ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;
 ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon,authenticated,service_role;
 CREATE TABLE existing(id int);`);
  const sql = readFileSync("scripts/supabase-bootstrap.sql", "utf8");
  await assert.rejects(admin.query(sql), { code: "P0001" });
  await admin.query("ROLLBACK; DROP TABLE existing");
  await admin.query(sql);
  const second = new pg.Pool({ ...config, user: "postgres" });
  try {
    await admin.query("select pg_advisory_lock(74512,26001)");
    await assert.rejects(applyMigrations(second), /Migration in progress/);
    await admin.query("select pg_advisory_unlock(74512,26001)");
  } finally {
    await second.end();
  }
  const count = await applyMigrations(admin);
  assert.ok(count >= 26);
  assert.equal(await applyMigrations(admin), count);
  const {
    rows: [first],
  } = await admin.query(
    "select id,hash from drizzle.__drizzle_migrations order by id limit 1",
  );
  await admin.query(
    "update drizzle.__drizzle_migrations set hash='fixture' where id=$1",
    [first.id],
  );
  await assert.rejects(applyMigrations(admin), /history mismatch/);
  await admin.query(
    "update drizzle.__drizzle_migrations set hash=$1 where id=$2",
    [first.hash, first.id],
  );
  assert.equal(await applyMigrations(admin), count);
  await assert.rejects(client.query("SELECT * FROM public.users"), {
    code: "42501",
  });
  await assert.rejects(client.query("SELECT public.reserve_request('x',1,1)"), {
    code: "42501",
  });
  const permissions = async () =>
    (await runtime.query(permissionsQuery)).rows[0];
  assert.deepEqual(await permissions(), {
    restricted: true,
    migrated: true,
    owner: false,
  });
  await assert.rejects(client.query("SELECT * FROM public.my_partner()"), {
    code: "42501",
  });
  await assert.rejects(
    client.query("SELECT * FROM public.partner_statement()"),
    { code: "42501" },
  );
  // Only exercise grant drift inside this disposable database.
  for (const [change, restore] of [
    [
      "grant execute on function public.partner_statement() to authenticated",
      "revoke execute on function public.partner_statement() from authenticated",
    ],
    [
      "grant execute on function public.apply_partner(text) to authenticated",
      "revoke execute on function public.apply_partner(text) from authenticated",
    ],
    [
      "alter table keyword_voice_notes disable row level security",
      "alter table keyword_voice_notes enable row level security",
    ],
    [
      "grant select(audio) on keyword_voice_notes to authenticated",
      "revoke select(audio) on keyword_voice_notes from authenticated",
    ],
    [
      "revoke delete on keyword_voice_notes from studio_app",
      "grant delete on keyword_voice_notes to studio_app",
    ],
    [
      "alter table keyword_voice_notes rename to missing",
      "alter table missing rename to keyword_voice_notes",
    ],
    [
      "revoke insert(detail) on studio_reports from studio_app",
      "grant insert(detail) on studio_reports to studio_app",
    ],
    [
      "grant select(email) on studio_privacy_requests to studio_app",
      "revoke select(email) on studio_privacy_requests from studio_app",
    ],
    [
      "revoke execute on function submit_studio_privacy_request(text,text) from studio_app",
      "grant execute on function submit_studio_privacy_request(text,text) to studio_app",
    ],
    [
      "grant execute on function submit_studio_privacy_request(text,text) to authenticated",
      "revoke execute on function submit_studio_privacy_request(text,text) from authenticated",
    ],
    [
      "grant select on studio_waitlist to service_role",
      "revoke select on studio_waitlist from service_role",
    ],
    [
      "alter table studio_privacy_requests rename to missing",
      "alter table missing rename to studio_privacy_requests",
    ],
  ]) {
    await admin.query(change);
    assert.equal((await permissions()).migrated, false, change);
    await admin.query(restore);
    assert.equal((await permissions()).migrated, true, restore);
  }
  const submit = "SELECT public.submit_studio_privacy_request($1,$2)";
  const contact = "visitor@example.test";
  await assert.rejects(client.query(submit, [contact, "delete"]), {
    code: "42501",
  });
  await assert.rejects(runtime.query("select * from studio_privacy_requests"), {
    code: "42501",
  });
  await assert.rejects(runtime.query("delete from studio_privacy_requests"), {
    code: "42501",
  });
  await assert.rejects(runtime.query(submit, [contact, "unknown"]), {
    code: "23514",
  });
  await runtime.query(submit, [contact.toUpperCase(), "delete"]);
  await runtime.query(submit, [contact, "delete"]);
  assert.deepEqual(
    (await admin.query("select email,purpose from studio_privacy_requests"))
      .rows,
    [{ email: contact, purpose: "delete" }],
  );
  const signup = "SELECT public.join_studio_waitlist($1,$2)";
  const email = "waitlist@example.test";
  await assert.rejects(client.query(signup, [email, null]), { code: "42501" });
  await assert.rejects(runtime.query("SELECT * FROM public.studio_waitlist"), {
    code: "42501",
  });
  await assert.rejects(
    runtime.query("INSERT INTO public.studio_waitlist(email) VALUES ($1)", [
      email,
    ]),
    { code: "42501" },
  );
  await runtime.query(signup, [email.toUpperCase(), null]);
  await runtime.query(signup, [email, "1234567890"]);
  assert.deepEqual(
    (await admin.query("SELECT email,phone FROM public.studio_waitlist")).rows,
    [{ email, phone: null }],
  );
  await assert.rejects(
    runtime.query("CREATE TABLE public.unexpected(id int)"),
    { code: "42501" },
  );
  assert.equal(
    (await runtime.query("SELECT count(*) FROM users")).rows[0].count,
    "0",
  );
  assert.equal(
    (await runtime.query("SELECT reserve_request(repeat('a',64),1,60) ok"))
      .rows[0].ok,
    true,
  );
  assert.equal(
    (
      await admin.query(
        `SELECT count(*) FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND has_table_privilege(oid,'public.users','SELECT')`,
      )
    ).rows[0].count,
    "0",
  );
  console.log(
    "Fresh database guard, migration lock, checksum verification, restricted runtime and API role isolation passed",
  );
} finally {
  await Promise.all([admin.end(), runtime.end(), client.end()]);
  if (running)
    execFileSync(bin + "/pg_ctl", ["-D", dir, "-m", "fast", "-w", "stop"]);
  rmSync(dir, { recursive: true, force: true });
}
