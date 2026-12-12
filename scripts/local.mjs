import {
  mkdirSync,
  existsSync,
  writeFileSync,
  readFileSync,
  openSync,
} from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import pg from "pg";
const secret = () => randomBytes(32).toString("hex");
const dir = resolve(".local"),
  data = dir + "/pg",
  bin = resolve("node_modules/@embedded-postgres/linux-x64/native/bin/");
mkdirSync(dir, { recursive: true, mode: 0o700 });
if (!existsSync(".env")) {
  const root = secret(),
    app = secret();
  writeFileSync(
    ".env",
    `APP_URL=http://localhost:3000
ADMIN_HOST=admin.localhost:3000
AUTH_SECRET=${secret()}
DATABASE_URL=postgres://studio_app:${app}@127.0.0.1:55432/postgres
DIRECT_DATABASE_URL=postgres://postgres:${root}@127.0.0.1:55432/postgres
EMAIL_FROM=studio@example.test
LOCAL_MAILBOX=true
`,
    { flag: "wx", mode: 0o600 },
  );
}
const cfg = Object.fromEntries(
  readFileSync(".env", "utf8")
    .trim()
    .split("\n")
    .map((s) => s.split("=")),
);
if (
  !cfg.DIRECT_DATABASE_URL?.match(
    /^postgres:\/\/postgres:[a-f0-9]{64}@127\.0\.0\.1:55432\/postgres$/,
  ) ||
  !cfg.DATABASE_URL?.match(
    /^postgres:\/\/studio_app:[a-f0-9]{64}@127\.0\.0\.1:55432\/postgres$/,
  )
)
  throw Error("Use db:migrate for an external database.");
if (!existsSync(data + "/PG_VERSION")) {
  writeFileSync(dir + "/pw", new URL(cfg.DIRECT_DATABASE_URL).password, {
    mode: 0o600,
  });
  execFileSync(bin + "/initdb", [
    "-D",
    data,
    "-U",
    "postgres",
    "--pwfile=" + dir + "/pw",
    "-A",
    "scram-sha-256",
    "--locale=C",
    "-E",
    "UTF8",
  ]);
}
let running = false;
if (existsSync(data + "/postmaster.pid")) {
  const pid = Number(
    readFileSync(data + "/postmaster.pid", "utf8").split("\n")[0],
  );
  try {
    process.kill(pid, 0);
    running = true;
  } catch (err) {
    if (err.code !== "ESRCH") throw err;
  }
}
if (!running) {
  const log = openSync(dir + "/postgres.log", "a");
  spawn(
    bin + "/postgres",
    ["-D", data, "-h", "127.0.0.1", "-p", "55432", "-k", dir],
    { detached: true, stdio: ["ignore", log, log] },
  ).unref();
}
for (let n = 0; n < 50; n++) {
  const client = new pg.Client({ connectionString: cfg.DIRECT_DATABASE_URL });
  try {
    await client.connect();
  } catch (e) {
    if (n === 49) throw e;
    await new Promise((done) => setTimeout(done, 100));
    continue;
  }
  if (
    !(await client.query("select 1 from pg_roles where rolname='studio_app'"))
      .rowCount
  )
    await client.query(
      "create role studio_app login password '" +
        new URL(cfg.DATABASE_URL).password +
        "'",
    );
  await client.end();
  console.log("Local PostgreSQL ready");
  break;
}
