import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { request } from "node:http";
import { Client } from "pg";
import { adapter } from "../lib/auth/adapter";
import { provision, pool } from "../lib/db/scoped";
import { openToken } from "../lib/instagram";
import { localBenchmark } from "./local-benchmark";

export async function rehearseInstagram(
  url: string,
  email: string,
  account: string,
  secret: string,
  key: Buffer,
) {
  const root = new Client({ connectionString: localBenchmark().admin });
  await root.connect();
  const host = new URL(url).host,
    token = randomUUID();
  function call(
    path: string,
    headers: Record<string, string> = {},
    body?: string,
  ) {
    return new Promise<{
      status: number | undefined;
      location: string | undefined;
      text: string;
    }>((ok, fail) => {
      const req = request(
        {
          hostname: "127.0.0.1",
          port: 3193,
          path,
          method: body === undefined ? "GET" : "POST",
          headers: { host, "x-forwarded-proto": "https", ...headers },
        },
        (res) => {
          let text = "";
          res.setEncoding("utf8");
          res.on("data", (chunk) => (text += chunk));
          res.on("end", () =>
            ok({
              status: res.statusCode,
              location: res.headers.location,
              text,
            }),
          );
          res.on("error", fail);
        },
      );
      req.on("error", fail);
      req.setTimeout(15000, () =>
        req.destroy(Error("Local request timed out")),
      );
      req.end(body);
    });
  }
  try {
    const { person, id } = await provision(email, null, new Date());
    try {
      await adapter(host).createSession!({
        sessionToken: token,
        userId: person.id,
        expires: new Date(Date.now() + 600000),
      });
      const session = { cookie: "__Secure-authjs.session-token=" + token };
      const switchProfile = (workspace: string, site: string) =>
        call(
          "/api/instagram/selection",
          {
            ...session,
            origin: "null",
            "sec-fetch-site": site,
            "sec-fetch-mode": "navigate",
            "content-type": "application/x-www-form-urlencoded",
          },
          new URLSearchParams({ workspace, account: "" }).toString(),
        );
      assert.equal((await switchProfile(id, "cross-site")).status, 403);
      assert.equal((await switchProfile(id, "same-site")).status, 403);
      assert.equal(
        (await switchProfile(randomUUID(), "same-origin")).status,
        403,
      );
      assert.equal((await switchProfile(id, "same-origin")).status, 303);
      const connect = (workspace: string) =>
        call(
          "/api/instagram/connect",
          { ...session, origin: url, "x-workspace": workspace },
          "",
        );
      assert.equal((await connect(randomUUID())).status, 403);
      const first = await connect(id);
      assert.equal(first.status, 200);
      const oldState = new URL(JSON.parse(first.text).url).searchParams.get(
        "state",
      );
      const pending = await call("/settings/instagram", session);
      assert.ok(pending.text.includes("Waiting for Meta"));
      await connect(id);
      const superseded = await call(
        "/api/instagram/callback?state=" + oldState + "&code=approved",
        session,
      );
      assert.equal(
        superseded.location,
        url + "/settings/instagram?status=state",
      );
      for (const [code, status] of [
        ["rejected", "grant&reason=400-100-0"],
        ["missing", "profile&reason=100-100-100-100-100-100"],
        ["approved", "connected"],
      ]) {
        const start = await connect(id);
        assert.equal(start.status, 200);
        const login = new URL(JSON.parse(start.text).url);
        assert.equal(login.origin, "https://www.facebook.com");
        assert.equal(
          login.searchParams.get("redirect_uri"),
          url + "/api/instagram/callback",
        );
        const state = login.searchParams.get("state")!;
        assert.match(state, /^[a-f0-9]{64}$/);
        const callback = () =>
          call(
            "/api/instagram/callback?state=" + state + "&code=" + code,
            session,
          );
        const result = await callback();
        assert.equal(result.status, 303);
        assert.equal(
          result.location,
          url + "/settings/instagram?status=" + status,
        );
        assert.equal(
          (await callback()).location,
          url + "/settings/instagram?status=state",
        );
        const rows = await root.query(
          "select sealed from instagram_accounts where workspace_id=$1 and account=$2",
          [id, account],
        );
        assert.equal(rows.rowCount, code === "approved" ? 1 : 0);
        if (rows.rowCount)
          assert.equal(
            openToken(rows.rows[0].sealed, key, id + ":" + account),
            "fb:" + account + ":fixture-token",
          );
      }
      const settings = await call(
        "/settings/instagram?status=connected",
        session,
      );
      assert.equal(settings.status, 200);
      assert.ok(!settings.text.includes("Waiting for Meta"));
      assert.ok(
        settings.text.includes("studio_fixture") &&
          settings.text.includes("Studio access until"),
      );
      assert.ok(!settings.text.includes("fixture-token"));
      assert.ok(settings.text.includes("Check subscription"));
      assert.ok(settings.text.includes("No live delivery yet"));
      const connection = async () =>
        (
          await root.query(
            "select id,expires > now()+interval '29 days' as valid from instagram_accounts where workspace_id=$1",
            [id],
          )
        ).rows[0];
      const row = await connection();
      assert.equal(row.valid, true);
      await root.query(
        "update instagram_accounts set expires=now()-interval '1 hour' where workspace_id=$1",
        [id],
      );
      assert.ok(
        (await call("/settings/instagram", session)).text.includes(
          "Check access with Meta",
        ),
      );
      const recheck = (workspace: string, selected = row.id) =>
        call(
          "/api/instagram/recheck",
          {
            ...session,
            origin: url,
            "content-type": "application/x-www-form-urlencoded",
          },
          new URLSearchParams({
            workspace,
            selected,
            connection: row.id,
          }).toString(),
        );
      assert.equal((await recheck(randomUUID())).status, 403);
      assert.equal(
        (await recheck(id, randomUUID())).location,
        url + "/settings/instagram?status=switched",
      );
      assert.equal((await connection()).valid, false);
      const verified = await recheck(id);
      assert.equal(verified.status, 303);
      assert.equal(
        verified.location,
        url + "/settings/instagram?status=verified",
      );
      assert.deepEqual(await connection(), row);
      const payload = JSON.stringify({
        object: "instagram",
        entry: [
          {
            id: account,
            time: Math.floor(Date.now() / 1000),
            changes: [
              {
                field: "comments",
                value: { id: "1234", from: { id: "123" }, text: "Comment" },
              },
            ],
            messaging: [
              {
                sender: { id: "123" },
                recipient: { id: account },
                timestamp: Date.now(),
                message: { mid: randomUUID(), text: "Hello" },
              },
            ],
          },
        ],
      });
      const webhook = (signature: string) =>
        call(
          "/api/webhooks/instagram",
          {
            "x-hub-signature-256": signature,
            "content-type": "application/json",
          },
          payload,
        );
      assert.equal((await webhook("")).status, 403);
      const signature =
        "sha256=" + createHmac("sha256", secret).update(payload).digest("hex");
      for (let i = 0; i < 2; i++)
        assert.equal((await webhook(signature)).status, 200);
      assert.equal(
        (
          await root.query(
            "select id from inbox_messages where workspace_id=$1",
            [id],
          )
        ).rowCount,
        2,
      );
      const delivered = await call("/settings/instagram", session);
      assert.equal(delivered.status, 200);
      assert.ok(delivered.text.includes("Live inbox"));
      assert.ok(!delivered.text.includes("No live delivery yet"));
      assert.ok(!delivered.text.includes("fixture-token"));
      await root.query(
        "update instagram_accounts set expires=now() - interval '1 minute' where workspace_id=$1",
        [id],
      );
      const expired = await call("/settings/instagram", session);
      assert.equal(expired.status, 200);
      assert.ok(expired.text.includes("Studio access has expired."));
      console.log(
        "Instagram grant, profile discovery, encrypted connection, replay protection and signed inbox delivery passed",
      );
    } finally {
      await root.query("delete from audit_log where actor=$1", [person.id]);
      await root.query("delete from workspaces where created_by=$1", [
        person.id,
      ]);
      await root.query("delete from users where id=$1", [person.id]);
    }
  } finally {
    await root.end();
    await pool.end();
  }
}
