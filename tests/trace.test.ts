import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { track, trackSync, currentTraceId, jobOperation } from "../lib/trace";
import { operations } from "../lib/trace-operations";
import { reportFailure } from "../lib/failures";
import { routeArea } from "../lib/route-area";

function capture(t: TestContext) {
  const lines: string[] = [];
  for (const level of ["info", "warn", "error"] as const)
    t.mock.method(console, level, (line: string) => lines.push(line));
  return lines;
}
test("parallel operations isolate references, nested jobs and handled errors", async (t) => {
  const lines = capture(t);
  const ids = await Promise.all(
    Array.from({ length: 12 }, async () =>
      track("api.cron.insights.GET", async () => {
        const id = currentTraceId();
        await track("job.insights", async () => {
          await new Promise((resolve) => setImmediate(resolve));
          reportFailure("analytics.sync", new Error("secret"));
          return true;
        });
        assert.equal(currentTraceId(), id);
        return id;
      }),
    ),
  );
  assert.equal(new Set(ids).size, 12);
  assert.equal(currentTraceId(), undefined);
  assert.ok(!lines.join("").includes("secret"));
  const entries = lines.map((line) => JSON.parse(line));
  assert.equal(entries.length, 36);
  for (const id of ids) {
    const child = entries.find((x) => x.parentId === id);
    assert.equal(child.failures, 1);
    assert.ok(child.durationMs >= 0);
    assert.equal(
      entries.find(
        (x) => x.event === "studio.failure" && x.traceId === child.traceId,
      ).operation,
      "analytics.sync",
    );
  }
});
test("outcomes omit private values and preserve redirects, exceptions, streams and cancellation", async (t) => {
  const lines = capture(t);
  const response = new Response("secret", {
    status: 403,
    headers: { "set-cookie": "secret" },
  });
  assert.equal(
    trackSync("api.webhooks.instagram.GET", () => response),
    response,
  );
  assert.equal(await response.text(), "secret");
  await track("action.create.saveDraft", async () => ({ error: "secret" }));
  for (const error of [
    Object.assign(Error("secret"), { digest: "NEXT_REDIRECT;secret" }),
    new DOMException("secret", "AbortError"),
    "secret",
  ]) {
    await assert.rejects(
      track("action.create.saveDraft", async () => {
        throw error;
      }),
      (e) => e === error,
    );
  }
  await track("job.mail", async () => false);
  assert.equal(jobOperation("secret"), "job.other");
  assert.equal(routeArea("/s/secret"), "s");
  assert.equal(routeArea("/secret"), "other");
  assert.ok(!lines.join("").includes("secret"));
  assert.deepEqual(
    lines.map((l) => JSON.parse(l).outcome),
    ["rejected", "rejected", "control_flow", "cancelled", "failed"],
  );
});
test("logging cannot break responses or invoke result getters", async (t) => {
  let reads = 0;
  const result = {
    get error() {
      reads++;
      throw Error();
    },
  };
  t.mock.method(console, "info", () => {
    throw Error("unavailable");
  });
  assert.equal(
    await track("action.create.createDraft", async () => result),
    result,
  );
  assert.equal(reads, 0);
});
test("every route handler and server action has its own static operation", () => {
  const found = new Set<string>();
  for (const path of readdirSync("app", {
    recursive: true,
    encoding: "utf8",
  })) {
    if (!/\.tsx?$/.test(path)) continue;
    const source = readFileSync("app/" + path, "utf8");
    const api = path.endsWith("route.ts");
    if (!api && !source.includes("use server")) continue;
    const file = ts.createSourceFile(
      path,
      source,
      ts.ScriptTarget.Latest,
      true,
    );
    const server = (n: ts.Node | undefined) =>
      n &&
      ts.isExpressionStatement(n) &&
      ts.isStringLiteral(n.expression) &&
      n.expression.text === "use server";
    const whole = server(file.statements[0]);
    function visit(n: ts.Node) {
      if (
        ts.isFunctionDeclaration(n) ||
        ts.isArrowFunction(n) ||
        ts.isFunctionExpression(n)
      ) {
        const declaration = ts.isVariableDeclaration(n.parent)
          ? n.parent.parent.parent
          : n;
        const exported =
          ts.canHaveModifiers(declaration) &&
          ts
            .getModifiers(declaration)
            ?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
        const body = n.body;
        if (
          body &&
          ((exported && (api || whole)) ||
            (ts.isBlock(body) && server(body.statements[0])))
        ) {
          const label = body
            .getText(file)
            .match(/\btrack(?:Sync)?\(\s*"([^"]+)"/)?.[1];
          assert.ok(label && label.startsWith(api ? "api." : "action."), path);
          assert.ok(!found.has(label), label);
          found.add(label);
        }
      }
      ts.forEachChild(n, visit);
    }
    visit(file);
  }
  assert.deepEqual(
    found,
    new Set(operations.filter((x) => /^(action|api)\./.test(x))),
  );
});

test("blocked reports fall back locally without retrying or sending guest reports", async (t) => {
  const lines = capture(t);
  const location = { pathname: "/overview" };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location },
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "window");
  });
  const send = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 429 }),
  );
  const id = reportFailure("browser.promise", Error("secret"));
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(id);
  assert.equal(JSON.parse(lines[0]).reference, id);
  reportFailure("browser.promise", Error("secret"));
  location.pathname = "/editor";
  reportFailure("editor.save", Error("secret"));
  assert.equal(send.mock.callCount(), 1);
  assert.equal(lines.length, 2);
  assert.ok(!lines.join("").includes("secret"));
});
