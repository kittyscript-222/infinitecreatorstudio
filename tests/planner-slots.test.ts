import assert from "node:assert/strict";
import test from "node:test";
import { overlap } from "../lib/planner-slots";
const event = (id: string, time: string) => ({
  id,
  scheduledFor: new Date(time + "Z"),
});
test("planner warnings compare instants and skip self, unscheduled and adjacent reminders", () => {
  const items = [
    event("self", "2030-02-01T17:30"),
    event("other", "2030-02-01T17:45"),
    { id: "waiting", scheduledFor: null },
  ];
  assert.equal(
    overlap(items, "self", "2030-02-01T12:30", "America/Lima"),
    undefined,
  );
  assert.equal(
    overlap(items, "self", "2030-02-01T13:00", "America/Lima"),
    undefined,
  );
  assert.equal(
    overlap(items, "self", "2030-02-01T12:31", "America/Lima")?.suggestion,
    "2030-02-01T13:00",
  );
  assert.equal(overlap(items, "self", "invalid", "UTC"), undefined);
});
test("a suggestion clears a chain of reminders across a month boundary", () => {
  const items = [
    event("b", "2030-02-01T00:00"),
    event("a", "2030-01-31T23:45"),
    event("c", "2030-02-01T00:22"),
  ];
  const result = overlap(items, "d", "2030-01-31T23:50", "UTC");
  assert.equal(result?.conflicts.length, 2);
  assert.equal(result?.suggestion, "2030-02-01T00:37");
  assert.equal(overlap(items, "d", result.suggestion, "UTC"), undefined);
});
test("suggestions skip missing and ambiguous daylight saving times", () => {
  const zone = "America/New_York";
  assert.equal(
    overlap([event("a", "2026-03-08T06:50")], "b", "2026-03-08T01:50", zone)
      ?.suggestion,
    "2026-03-08T03:05",
  );
  assert.equal(
    overlap([event("a", "2026-11-01T04:50")], "b", "2026-11-01T00:50", zone)
      ?.suggestion,
    "2026-11-01T02:05",
  );
});
