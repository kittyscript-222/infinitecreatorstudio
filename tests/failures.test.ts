import { test } from "node:test";
import assert from "node:assert/strict";
import { reportFailure, ignored, validReport } from "../lib/failures";
import { onRequestError } from "../instrumentation";
import { POST } from "../app/api/diagnostics/route";
import { feedback, UserError } from "../lib/user-error";

test("diagnostics only record controlled fields and preserve framework control flow", async (t) => {
  const lines: string[] = [];
  t.mock.method(console, "error", (...parts: string[]) => lines.push(...parts));
  const secret = "private-example@invalid.test";
  const err = Object.assign(new Error(secret), {
    cause: secret,
    digest: "1234567",
    name: secret,
  });
  const id = reportFailure("editor.save", err);
  assert.ok(id);
  await onRequestError(
    err,
    {
      method: "POST",
      path: "/reels/" + secret,
      headers: { authorization: secret },
    },
    {
      routerKind: "App Router",
      revalidateReason: undefined,
      routeType: "action",
      routePath: "/(studio)/reels/[id]",
    },
  );
  assert.equal(lines.length, 2);
  assert.ok(!lines.join("").includes(secret));
  assert.equal(JSON.parse(lines[0]).reference, id);
  assert.deepEqual(JSON.parse(lines[1]), {
    event: "studio.request_failed",
    area: "reels",
    operation: "action",
    reference: "1234567",
    category: "unexpected",
  });
  assert.equal(feedback(err, "Try again"), "Try again");
  assert.equal(
    feedback(new UserError("Choose a smaller file"), "fallback"),
    "Choose a smaller file",
  );
  for (const digest of [
    "NEXT_REDIRECT;push;/;307;",
    "NEXT_HTTP_ERROR_FALLBACK;404",
  ]) {
    assert.equal(
      reportFailure("editor.save", Object.assign(new Error(), { digest })),
      undefined,
    );
  }
  assert.ok(ignored(new DOMException("Canceled", "AbortError")));
  assert.equal(lines.length, 2);
});
test("unavailable logger or hostile thrown objects do not break recovery", (t) => {
  t.mock.method(console, "error", () => {
    throw new Error("log unavailable");
  });
  const obj = Object.defineProperty(new Error(), "name", {
    get() {
      throw Error("broken");
    },
  });
  assert.doesNotThrow(() => reportFailure("editor.save", obj));
});
test("browser reporting accepts only predefined events and bounds volume and payloads", async (t) => {
  const lines: string[] = [];
  t.mock.method(console, "error", (line: string) => lines.push(line));
  const before = process.env.APP_URL;
  const origin = "https://studio.example";
  process.env.APP_URL = origin;
  t.after(() => {
    if (before === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = before;
  });
  const report = {
    operation: "browser.promise",
    category: "unexpected",
    reference: crypto.randomUUID(),
  };
  const send = (value: unknown, site = origin) =>
    POST(
      new Request(origin + "/api/diagnostics", {
        method: "POST",
        headers: {
          origin: site,
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
        },
        body: JSON.stringify(value),
      }),
    );
  assert.equal((await send(report, "https://other.example")).status, 403);
  for (const bad of [
    null,
    { ...report, message: "private" },
    { ...report, reference: "user@example.org" },
    { ...report, operation: "malformed" },
    { ...report, category: "private" },
  ]) {
    assert.ok(!validReport(bad));
    assert.equal((await send(bad)).status, 400);
  }
  assert.equal((await send("x".repeat(300))).status, 400);
  assert.equal(lines.length, 0);
  t.mock.method(Date, "now", () => 100000);
  for (let i = 0; i < 5; i++) assert.equal((await send(report)).status, 204);
  assert.equal((await send(report)).status, 429);
  assert.equal(lines.length, 5);
  assert.equal(JSON.parse(lines[0]).source, "browser");
});
