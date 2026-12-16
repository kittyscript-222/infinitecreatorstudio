import { sql } from "drizzle-orm";
import { domains } from "../commerce/domains";
import { kitBatch, kitReady, syncKit } from "../commerce/kit";
import { config } from "../instagram";
import { validHost } from "../hostname";
import { refreshDue } from "./health";
import { db } from "./scoped";
import { runDue, selected } from "./worker";

// A provider failure must not starve the other clients in a claimed batch.
export async function processBatch<T>(
  rows: T[],
  processItem: (row: T) => Promise<unknown>,
  stopAt = Infinity,
) {
  let failed = false;
  for (let i = 0; i < rows.length; i += 6) {
    if (Date.now() >= stopAt) throw Error("Maintenance time budget exhausted");
    const results = await Promise.allSettled(
      rows.slice(i, i + 6).map(async (row) => processItem(row)),
    );
    if (results.some((r) => r.status === "rejected")) failed = true;
  }
  if (failed) throw Error("Maintenance items deferred");
}
export async function verifyDomains(stopAt = Infinity) {
  if (!process.env.STOREFRONT_CNAME) return;
  const { rows } = await db.execute<{ workspace: string; actor: string }>(
    sql`select * from due_domains()`,
  );
  await processBatch(
    rows,
    (d) => domains(d.actor, d.workspace).verify(),
    stopAt,
  );
}
export async function followUp() {
  await db.execute(sql`select review_quiet_threads()`);
}
export async function syncAudience(stopAt = Infinity) {
  await processBatch(await kitBatch(), (item) => syncKit(item), stopAt);
}
export function maintenance(stopAt: number) {
  const tasks: Promise<boolean>[] = [];
  const add = (name: string, run: () => Promise<void>) =>
    tasks.push(runDue(selected(name)[0], run));
  if (validHost(process.env.STOREFRONT_CNAME || ""))
    add("domains", () => verifyDomains(stopAt));
  if (kitReady()) add("audience", () => syncAudience(stopAt));
  const ig = config();
  if (ig && !ig.loginConfig) add("refresh", () => refreshDue(stopAt));
  if (
    ig &&
    process.env.INSTAGRAM_INBOX === "true" &&
    process.env.INSTAGRAM_AUTOMATIC === "true"
  )
    add("handoff", followUp);
  return tasks;
}
