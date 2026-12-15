import { rehearseInstagram } from "./instagram-rehearsal";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:https";
import { request } from "node:http";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { localBenchmark } from "./local-benchmark";

async function run() {
  const { db } = localBenchmark();
  const cwd = await mkdtemp("/tmp/studio-monitor-");
  const url = "https://127.0.0.1:3194";
  const email = randomUUID() + "@example.test",
    account = BigInt("0x" + randomBytes(10).toString("hex")).toString(),
    secret = randomBytes(32).toString("hex"),
    key = randomBytes(32);
  const env = {
    NODE_ENV: "production" as const,
    PATH: process.env.PATH,
    APP_URL: url,
    NODE_EXTRA_CA_CERTS: cwd + "/cert.pem",
  };
  try {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-days",
        "1",
        "-subj",
        "/CN=localhost",
        "-addext",
        "subjectAltName=IP:127.0.0.1",
        "-keyout",
        "key.pem",
        "-out",
        "cert.pem",
      ],
      { cwd, stdio: "ignore" },
    );
    for (const p of [
      ".next",
      "node_modules",
      "package.json",
      "next.config.mjs",
    ])
      await symlink(resolve(p), cwd + "/" + p);
    const upstream = spawn(
      process.execPath,
      [
        "--import",
        resolve("scripts/meta-fixture.mjs"),
        "node_modules/next/dist/bin/next",
        "start",
        "-H",
        "127.0.0.1",
        "-p",
        "3193",
      ],
      {
        cwd,
        stdio: ["ignore", "pipe", "inherit"],
        env: {
          ...env,
          VERCEL: "1",
          DATABASE_URL: db,
          AUTH_SECRET: randomBytes(32).toString("hex"),
          ADMIN_HOST: "admin.example.test",
          STUDIO_ACCESS: "invite",
          STUDIO_INVITE_EMAILS: email,
          META_APP_ID: "456",
          META_LOGIN_CONFIG_ID: "789",
          META_APP_SECRET: secret,
          META_GRAPH_VERSION: "v27.0",
          INSTAGRAM_REDIRECT_URI: url + "/api/instagram/callback",
          INSTAGRAM_INBOX: "true",
          TOKEN_ENCRYPTION_KEY: key.toString("base64"),
          FIXTURE_ACCOUNT: account,
          AUTH_GOOGLE_ID: "fixture",
          AUTH_GOOGLE_SECRET: "fixture",
          NEXT_TELEMETRY_DISABLED: "1",
        },
      },
    );
    const closed = once(upstream, "close");
    try {
      await new Promise<void>((ok, fail) => {
        const timer = setTimeout(
          () => fail(Error("Local startup timed out")),
          30000,
        );
        upstream.stdout.on("data", (chunk) => {
          if (chunk.toString().includes("Ready in")) {
            clearTimeout(timer);
            ok();
          }
        });
        upstream.once("exit", () => {
          clearTimeout(timer);
          fail(Error("Local server exited"));
        });
      });
      await rehearseInstagram(url, email, account, secret, key);
      let outage = false;
      const proxy = createServer(
        {
          cert: await readFile(cwd + "/cert.pem"),
          key: await readFile(cwd + "/key.pem"),
        },
        (req, res) => {
          if (outage && req.url === "/api/health/ready") {
            res.writeHead(503).end();
            return;
          }
          if (
            req.method !== "GET" ||
            ![
              "/",
              "/login",
              "/editor",
              "/carousel",
              "/prompter",
              "/privacy",
              "/data-deletion",
              "/ops",
              "/api/publish/media/voice/invalid.mp3",
              "/api/cron/delivery",
              "/api/health/ready",
              "/api/health/live",
            ].includes(req.url ?? "")
          ) {
            res.writeHead(404).end();
            return;
          }
          const call = request(
            {
              hostname: "127.0.0.1",
              port: 3193,
              path: req.url,
              headers: {
                host: new URL(url).host,
                "x-forwarded-proto": "https",
              },
            },
            (reply) => {
              res.writeHead(reply.statusCode ?? 502, reply.headers);
              reply.pipe(res);
            },
          );
          call.on("error", () => res.writeHead(502).end());
          call.end();
        },
      );
      proxy.listen(3194, "127.0.0.1");
      await once(proxy, "listening");
      try {
        const probe = async () => {
          const child = spawn(process.execPath, ["scripts/check-site.mjs"], {
            env,
            stdio: "inherit",
          });
          return (await once(child, "close"))[0];
        };
        assert.equal(await probe(), 0);
        outage = true;
        console.log(
          "Simulating an outage. Expect the readiness probe to fail.",
        );
        assert.equal(await probe(), 1);
        console.log("HTTPS checks and outage detection passed");
      } finally {
        proxy.close();
      }
    } finally {
      if (upstream.exitCode === null) upstream.kill("SIGTERM");
      const timer = setTimeout(() => upstream.kill("SIGKILL"), 5000);
      await closed;
      clearTimeout(timer);
    }
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
run();
