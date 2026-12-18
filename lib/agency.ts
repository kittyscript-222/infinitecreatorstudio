import { monthlyPlans, monthlyLabel } from "./pricing";
export const elitePlans = {
  ELITE_MONTH: {
    label: monthlyLabel("ELITE_MONTH"),
    cents: monthlyPlans.ELITE_MONTH.dollars * 100,
    credits: 3000,
  },
  ELITE_YEAR: {
    label: "Elite Agency · $5,990 annually",
    cents: 599000,
    credits: 36000,
  },
} as const;
export function elitePlan(key: string | null) {
  return key === "ELITE_MONTH" || key === "ELITE_YEAR"
    ? elitePlans[key]
    : undefined;
}
export function hasElite(
  info:
    | {
        plan: string | null;
        status: string;
        valid_until: Date | string | null;
        subscription: string | null;
      }
    | undefined,
  now = Date.now(),
) {
  return !!(
    info?.subscription &&
    elitePlan(info.plan) &&
    ["active", "trialing"].includes(info.status) &&
    info.valid_until &&
    new Date(info.valid_until).getTime() > now
  );
}
export type Deadline = {
  id: string;
  title: string;
  at: string;
  stage: "draft" | "changes" | "review";
};
export function compareDelivery(a: Load, b: Load) {
  const due = (row: Load) =>
    row.deadline ? Date.parse(row.deadline.at) : Number.MAX_SAFE_INTEGER;
  return (
    due(a) - due(b) ||
    b.pending - a.pending ||
    b.changes - a.changes ||
    b.review - a.review
  );
}
export type Load = {
  deadline?: Deadline | null;
  drafts: number;
  changes: number;
  review: number;
  ready: number;
  scheduled: number;
  pending: number;
};
export const destinations = {
  margin: "/director#margin",
  revisions: "/content?state=changes",
  review: "/review",
  schedule: "/content?state=approved&plan=undated",
  drafts: "/content?state=draft",
  week: "/week",
  calendar: "/planner",
  analytics: "/performance",
} as const;
export function productionTask(row: Load, target: number) {
  const gap = Math.max(0, target - row.scheduled);
  if (row.changes)
    return { gap, go: "revisions", label: "Revise drafts" } as const;
  if (row.review) return { gap, go: "review", label: "Review posts" } as const;
  if (gap && row.ready)
    return { gap, go: "schedule", label: "Schedule approved work" } as const;
  if (gap && row.drafts)
    return { gap, go: "drafts", label: "Finish drafts" } as const;
  if (gap) return { gap, go: "week", label: "Create a week" } as const;
  return { gap, go: "calendar", label: "View calendar" } as const;
}
export function deliveryCsv(
  rows: { title: string; kind: string; scheduledFor: Date }[],
) {
  const cell = (s: string) =>
    '"' +
    (/^[\s\u0000-\u001f]*[=+@-]/.test(s) ? "'" : "") +
    s.replace(/[\r\n\t]+/g, " ").replaceAll('"', '""') +
    '"';
  return (
    [
      "Planned date (UTC),Format,Approved title",
      ...rows.map((r) =>
        [r.scheduledFor.toISOString(), r.kind, r.title].map(cell).join(","),
      ),
    ].join("\r\n") + "\r\n"
  );
}

export function forecast(
  row: Load & { gap: number },
  minutes: { create: number; revise: number; review: number },
) {
  let remaining = Math.max(0, row.gap - row.ready);
  const approvals = Math.min(remaining, row.review);
  remaining -= approvals;
  const revisions = Math.min(remaining, row.changes);
  remaining -= revisions;
  const drafts = Math.min(remaining, row.drafts);
  const fresh = remaining - drafts;
  return {
    approvals,
    revisions,
    drafts,
    fresh,
    minutes:
      (approvals + revisions + remaining) * minutes.review +
      (revisions + drafts) * minutes.revise +
      fresh * minutes.create,
  };
}

export function deliveryAlert(load: Load, expired: boolean, now: Date) {
  const hours = load.deadline
    ? (Date.parse(load.deadline.at) - +now) / 3600000
    : Infinity;
  if (hours <= 48) {
    const task =
      load.deadline?.stage === "review"
        ? "Get approval"
        : load.deadline?.stage === "changes"
          ? "Resolve revisions"
          : "Finish the draft";
    return {
      urgent: true,
      label:
        (hours <= 0 ? "Overdue" : hours <= 24 ? "Due in 24h" : "Due in 48h") +
        " · " +
        task +
        " or move the date.",
    };
  }
  if (expired)
    return { urgent: true, label: "Reconnect Instagram before publishing." };
  if (load.changes)
    return {
      urgent: true,
      label: "Revisions requested. Return changes for approval.",
    };
  if (load.pending)
    return {
      urgent: false,
      label: "Check approval before the next planned date.",
    };
}
