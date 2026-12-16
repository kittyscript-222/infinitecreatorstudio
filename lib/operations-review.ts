import type { Outcomes } from "./intelligence";
import type { Post, attribution } from "./week";

export function leadAttention<
  T extends {
    stage: string;
    blocked: boolean;
    paused: boolean;
    lastInbound: Date;
    connection: string;
  },
>(rows: T[], now: Date) {
  return rows
    .flatMap((row) => {
      if (
        row.blocked ||
        row.connection === "practice" ||
        ["Won", "Closed", "Booked"].includes(row.stage)
      )
        return [];
      const elapsed = +now - +row.lastInbound;
      if (row.stage === "Handoff")
        return [{ row, label: "Requested a person", priority: 0 }];
      if (row.paused || elapsed < 0 || elapsed >= 86400000) return [];
      if (elapsed >= 20 * 3600000)
        return [{ row, label: "Last inbound 20–24h ago", priority: 1 }];
      if (["Qualified", "Link sent"].includes(row.stage))
        return [{ row, label: row.stage, priority: 2 }];
      return [];
    })
    .sort(
      (a, b) =>
        a.priority - b.priority || +a.row.lastInbound - +b.row.lastInbound,
    );
}

export function clientWork(
  clients: {
    budget?: { lead: string };
    pending: number;
    changes: number;
    gap: number;
  }[],
) {
  const groups = new Map<
    string,
    { clients: number; slots: number; changes: number; pending: number }
  >();
  for (const c of clients) {
    const key = c.budget?.lead.trim() || "Unassigned";
    const g = groups.get(key) ?? {
      clients: 0,
      slots: 0,
      changes: 0,
      pending: 0,
    };
    g.clients++;
    g.slots += c.gap;
    g.pending += c.pending;
    g.changes += c.changes;
    groups.set(key, g);
  }
  return [...groups.entries()].sort(
    ([, a], [, b]) =>
      b.pending - a.pending || b.changes - a.changes || b.slots - a.slots,
  );
}

export function postCohort(
  posts: Post[],
  month: string,
  results: Outcomes | null,
  sales: ReturnType<typeof attribution>,
) {
  const ids = new Set(
    posts
      .filter((p) => p.published.toISOString().slice(0, 7) === month)
      .map((p) => p.id),
  );
  const entries = Object.entries(results ?? {}).filter(([id]) => ids.has(id));
  const amounts = new Map<string, number>();
  for (const sale of sales) {
    if (sale.post && ids.has(sale.post.id))
      amounts.set(
        sale.currency,
        (amounts.get(sale.currency) ?? 0) + sale.amount,
      );
  }
  return {
    total: ids.size,
    logged: entries.length,
    amounts: [...amounts],
    leads: entries.reduce((n, [, r]) => n + r.leads, 0),
    bookings: entries.reduce((n, [, r]) => n + r.bookings, 0),
    external: entries.reduce((n, [, r]) => n + Math.round(r.external * 100), 0),
  };
}
