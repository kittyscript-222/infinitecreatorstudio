import { publicToolsCheck } from "./public-tools-check";
import { localBenchmark } from "./local-benchmark";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { once } from "node:events";
import { Client } from "pg";
import { pool, provision } from "../lib/db/scoped";
import { adapter } from "../lib/auth/adapter";

const host = "127.0.0.1:3187",
  origin = "http://" + host;
const routes = [
  "/overview",
  "/planner",
  "/performance",
  "/ideas",
  "/reels",
  "/content",
];
async function main() {
  const { db, admin } = localBenchmark();
  const extended = process.argv.includes("--extended");
  const client = new Client({ connectionString: admin });
  const people: {
    marker: string;
    email: string;
    cookie: string;
    id: string;
  }[] = [];
  await client.connect();
  const cwd = await mkdtemp("/tmp/ics-http-");
  try {
    for (const path of [
      ".next",
      "node_modules",
      "next.config.mjs",
      "package.json",
    ])
      await symlink(resolve(path), cwd + "/" + path);
    const child = spawn(
      process.execPath,
      [
        "node_modules/next/dist/bin/next",
        "start",
        "-H",
        "127.0.0.1",
        "-p",
        "3187",
      ],
      {
        cwd,
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          NODE_ENV: "production",
          VERCEL: "1",
          APP_URL: origin,
          STUDIO_ACCESS: "open",
          ADMIN_HOST: "admin.localhost:3187",
          DATABASE_URL: db,
          AUTH_SECRET: randomBytes(32).toString("hex"),
          NEXT_TELEMETRY_DISABLED: "1",
          PATH: process.env.PATH,
        },
      },
    );
    const closed = once(child, "close");
    child.stderr.resume();
    try {
      await new Promise<void>((ok, fail) => {
        const timer = setTimeout(() => fail(Error("Startup timeout")), 30000);
        child.stdout.on("data", (chunk) => {
          if (chunk.toString().includes("Ready in")) {
            clearTimeout(timer);
            ok();
          }
        });
        child.once("exit", () => {
          clearTimeout(timer);
          fail(Error("Server exited"));
        });
      });
      for (let i = 0; i < (extended ? 64 : 32); i++) {
        const email = randomUUID() + "@example.test",
          token = randomUUID();
        const { person, id } = await provision(email, "Fixture", new Date());
        const marker = "Draft-" + randomUUID();
        people.push({
          marker,
          email,
          id: person.id,
          cookie: "authjs.session-token=" + token,
        });
        // Include old drafts without a style. Both gallery views must
        // still render this user's cards and omit every other user's.
        await client.query(
          `insert into content_pieces(workspace_id,kind,intent,title,data)
        select $1,'carousel','Grow',$2::text || ' ' || i,jsonb_build_object('platform','Instagram','caption',repeat('sample ',80))
        from generate_series(1,20) i`,
          [id, marker],
        );
        await adapter(host).createSession!({
          userId: person.id,
          sessionToken: token,
          expires: new Date(Date.now() + 600000),
        });
      }
      async function stage(concurrency: number, rounds: number) {
        const times: number[] = [],
          errors: Record<string, number> = {};
        const start = performance.now();
        await Promise.all(
          Array.from({ length: concurrency }, async (_, i) => {
            for (let j = 0; j < rounds; j++) {
              const person = people[(i + j * 8) % people.length],
                route = routes[(i + j) % routes.length];
              const before = performance.now();
              let issue = "";
              try {
                if (child.exitCode !== null || child.signalCode) throw Error();
                const res = await fetch(origin + route, {
                  headers: { cookie: person.cookie },
                  redirect: "manual",
                  signal: AbortSignal.timeout(15000),
                });
                const body = await res.text();
                if (res.status !== 200) issue = String(res.status);
                else if (
                  !body.includes(person.email) ||
                  (["/planner", "/overview", "/content"].includes(route) &&
                    !body.includes(person.marker)) ||
                  people.some(
                    (p) =>
                      p !== person &&
                      (body.includes(p.email) || body.includes(p.marker)),
                  )
                )
                  issue = "identity";
                else if (
                  !res.headers.get("cache-control")?.includes("no-store") ||
                  !res.headers
                    .get("content-security-policy")
                    ?.includes("strict-dynamic")
                )
                  issue = "headers";
              } catch {
                issue = "transport";
              }
              if (issue) {
                const key = route + " " + issue;
                errors[key] = (errors[key] ?? 0) + 1;
              }
              times.push(performance.now() - before);
            }
          }),
        );
        times.sort((a, b) => a - b);
        const p = (n: number) =>
          Math.round(times[Math.ceil(times.length * n) - 1]);
        const result = {
          concurrency,
          requests: times.length,
          requestsPerSecond: +(
            (1000 * times.length) /
            (performance.now() - start)
          ).toFixed(1),
          p50ms: p(0.5),
          p95ms: p(0.95),
          p99ms: p(0.99),
          errors,
        };
        console.log(JSON.stringify(result));
        if (Object.keys(errors).length) throw Error("Failed stage");
      }
      await stage(1, 4);
      await stage(4, 20);
      await stage(16, 20);
      await stage(32, 16);
      if (extended) await stage(64, 64);
      await stage(4, 12);
      if (process.env.GITHUB_ACTIONS === "true" || process.env.CHROME_BIN)
        await publicToolsCheck(origin);
    } finally {
      if (child.exitCode === null) child.kill("SIGTERM");
      const timer = setTimeout(() => child.kill("SIGKILL"), 5000);
      await closed;
      clearTimeout(timer);
    }
  } finally {
    try {
      const ids = [people.map((p) => p.id)];
      await client.query(
        "delete from audit_log where actor=any($1::uuid[])",
        ids,
      );
      await client.query(
        "delete from workspaces where created_by=any($1::uuid[])",
        ids,
      );
      await client.query("delete from users where id=any($1::uuid[])", ids);
    } finally {
      await client.end();
      await rm(cwd, { recursive: true, force: true });
    }
  }
}
main()
  .catch((e) => {
    console.error(
      [
        "Failed stage",
        "Local fixtures only",
        "Startup timeout",
        "Server exited",
      ].includes(e.message)
        ? e.message
        : "Check the local build, database and fixture cleanup",
    );
    process.exitCode = 1;
  })
  .finally(() => pool.end());
