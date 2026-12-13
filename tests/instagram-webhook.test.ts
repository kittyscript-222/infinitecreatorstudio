import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { GET, POST } from "../app/api/webhooks/instagram/route";

const endpoint = "https://example.test/api/webhooks/instagram";
test("Meta verifies the exact numeric challenge with the staging token only", async () => {
  process.env.META_WEBHOOK_VERIFY_TOKEN = "local-fixture";
  const verify = (token: string, challenge: string) =>
    GET(
      new Request(
        endpoint +
          "?" +
          new URLSearchParams({
            "hub.mode": "subscribe",
            "hub.verify_token": token,
            "hub.challenge": challenge,
          }),
      ),
    );
  const response = verify("local-fixture", "001234");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(await response.text(), "001234");
  assert.equal(verify("different", "001234").status, 403);
  assert.equal(verify("local-fixture", "<html>").status, 403);
});
test("Instagram accepts a signed empty test batch, never unsigned or altered payloads", async () => {
  const secret = "local-app-secret";
  process.env.META_APP_SECRET = secret;
  process.env.INSTAGRAM_INBOX = "true";
  const body = JSON.stringify({ object: "instagram", entry: [] });
  const sign = (raw: string) =>
    "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
  const deliver = async (raw: string, signature: string) =>
    (
      await POST(
        new Request(endpoint, {
          method: "POST",
          headers: { "x-hub-signature-256": signature },
          body: raw,
        }),
      )
    ).status;
  assert.equal(await deliver(body, ""), 403);
  assert.equal(await deliver(body + " ", sign(body)), 403);
  assert.equal(await deliver(body, sign(body)), 200);
  assert.equal(await deliver("{}", sign("{}")), 400);
  process.env.INSTAGRAM_INBOX = "false";
  assert.equal(await deliver(body, sign(body)), 503);
});
