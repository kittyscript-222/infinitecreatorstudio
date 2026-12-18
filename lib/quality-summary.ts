import type { Example, Outcome } from "./db/quality";
import { violations, type Rules } from "./writing-rules";

export function qualitySummary(
  examples: Example[],
  outcomes: Outcome[],
  recent: boolean,
) {
  const rows = examples.filter((e) => e.recent === recent);
  const checks = outcomes.filter((o) => o.recent === recent);
  const approved = rows.filter((e) => e.review === "approved");
  const total = (list: Outcome[]) => list.reduce((n, v) => n + v.count, 0);
  const passed = total(checks.filter((o) => o.result === "passed"));
  const repaired = total(checks.filter((o) => o.result === "repaired"));
  const blocked = total(checks.filter((o) => o.result === "blocked"));
  const reasons = ["rules", "writing", "evidence", "format"]
    .map((reason) => ({
      reason,
      count: total(checks.filter((o) => o.reason === reason)),
    }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count);
  return {
    count: total(checks),
    passed,
    repaired,
    blocked,
    reasons,
    pieces: rows.length,
    approved: approved.length,
    untouched: approved.filter((e) => !e.rounds).length,
    rounds: rows.reduce((n, e) => n + e.rounds, 0),
    changes: rows.filter((e) => e.review === "changes").length,
  };
}
export function replay(examples: Example[], rules: Rules) {
  return examples.map((e) => {
    const before = violations(e.original, rules);
    const after = violations(e.latest, rules);
    return {
      id: e.id,
      title: e.latest.lines[0],
      review: e.review,
      issue: after[0],
      fixed: before.length > 0 && !after.length,
      before: before[0],
      introduced: !before.length && after.length > 0,
    };
  });
}
