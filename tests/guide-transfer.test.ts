import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { stageGuide, takeGuide } from "../lib/guide-transfer";

function fixture() {
  const scope = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    account: randomUUID(),
  };
  const rows = new Map<string, string>();
  const storage = {
    setItem: (key: string, value: string) => rows.set(key, value),
    getItem: (key: string) => rows.get(key) ?? null,
    removeItem: (key: string) => rows.delete(key),
  } as unknown as Storage;
  return { storage, scope };
}

test("a brief belongs to one Studio editor, in one account, for one use", () => {
  const { storage, scope } = fixture();
  const stage = () =>
    stageGuide(storage, scope, "reel", "Late shifts", "Brand");
  stage();
  assert.deepEqual(takeGuide(storage, scope, "reel"), {
    topic: "Late shifts",
    intent: "Brand",
  });
  assert.equal(takeGuide(storage, scope, "reel"), undefined);
  stage();
  assert.equal(takeGuide(storage, scope, "carousel"), undefined);
  for (const key of ["account", "userId", "workspaceId"]) {
    stage();
    assert.equal(
      takeGuide(storage, { ...scope, [key]: randomUUID() }, "reel"),
      undefined,
    );
    assert.equal(takeGuide(storage, scope, "reel"), undefined);
  }
  const avatarId = randomUUID();
  stageGuide(storage, scope, "carousel", "Ingredients", "Brand", avatarId);
  assert.equal(takeGuide(storage, scope, "carousel")?.avatarId, avatarId);
  assert.throws(() =>
    stageGuide(storage, scope, "reel", " ".repeat(5), "Grow"),
  );
});
test("expired briefs never populate an editor", (t) => {
  const { storage, scope } = fixture();
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  stageGuide(storage, scope, "carousel", "Dinner for one", "Grow");
  t.mock.timers.tick(300000);
  assert.equal(takeGuide(storage, scope, "carousel"), undefined);
});
