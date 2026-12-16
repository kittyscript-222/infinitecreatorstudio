import test from "node:test";
import assert from "node:assert/strict";
import {
  accountChoices,
  manualHandle,
  readChoice,
} from "../lib/account-choice";

test("only select a current workspace connection and respect explicit All", () => {
  const rows = [{ id: "local", handle: "brand", expires: new Date(0) }];
  assert.equal(accountChoices(undefined, rows).active?.expired, true);
  assert.equal(accountChoices("", rows).active, undefined);
  assert.equal(accountChoices("foreign", rows).active, undefined);
  assert.equal(accountChoices("local", rows).connection, "local");
  assert.equal(accountChoices("local", []).connection, undefined);
});
test("manual names cannot authorize an account even with a matching handle", () => {
  const rows = [{ id: "local", handle: "brand", expires: new Date() }];
  const manual = accountChoices("manual:brand|brand|Brand", rows);
  assert.equal(manual.options.length, 2);
  assert.equal(manual.active?.manual, true);
  assert.equal(manual.connection, "practice");
  assert.equal(manualHandle(" @My.profile_2 "), "my.profile_2");
  for (const invalid of [
    ".first",
    "last.",
    "a..b",
    "a|b",
    "@@abc",
    "a/b",
    "a".repeat(31),
  ])
    assert.equal(manualHandle(invalid), "");
  assert.equal(
    readChoice("|" + Array.from({ length: 20 }, (_, i) => "test" + i).join("|"))
      .handles.length,
    15,
  );
});
