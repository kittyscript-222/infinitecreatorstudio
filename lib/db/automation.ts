import { sql } from "drizzle-orm";
import { db, scopedDb } from "./scoped";
import { inbox, live } from "./inbox";
import { content } from "./content";
import { studio } from "./studio";
import { replyPlan, writeReply, matchOffer } from "../agent";
import { configured } from "../ai/provider";
import { syncInsights } from "./health";
type Work = {
  actor: string;
  workspace: string;
  message_id: string;
  thread: string;
  rev: number;
  rule: number;
};
export async function claim() {
  if (!live() || process.env.INSTAGRAM_AUTOMATIC !== "true") return [];
  return (await db.execute<Work>(sql`select * from claim_replies()`)).rows;
}
export async function handle(job: Work, send: typeof fetch = fetch) {
  const {
    workspace: w,
    actor,
    thread: key,
    message_id: expected,
    rev,
    rule,
  } = job;
  const store = inbox(actor, w),
    brand = studio(actor, w),
    ledger = content(actor, w);
  const [row, r, products] = await Promise.all([
    store.detail(key),
    store.policy(),
    brand.offers(),
  ]);
  if (
    !row?.incoming ||
    row.lead.revision !== rev ||
    row.incoming.id !== expected ||
    row.attempt ||
    !r.automatic ||
    r.revision !== rule ||
    !live() ||
    process.env.INSTAGRAM_AUTOMATIC !== "true"
  )
    return;
  const handoff = () =>
    store.update(key, rev, {
      stage: "Handoff",
      product: row.lead.product || "",
      paused: true,
      note: "Review this message before replying.",
    });
  const p = replyPlan(row.incoming, row.lead, products, r);
  if (p.reason === "Outside reply hours") return "later";
  if (p.reason || !p.offer) {
    if (
      !row.lead.blocked &&
      !row.lead.paused &&
      !["Won", "Closed", "Handoff"].includes(row.lead.stage) &&
      p.reason !== "Outside the 24-hour reply window"
    )
      await handoff();
    return;
  }
  const matches = matchOffer(row.incoming.body, products);
  if (
    matches.length > 1 ||
    (matches.length === 1 && matches[0].id !== p.offer.id)
  )
    return handoff();
  let text = p.suggestion;
  if (!p.comment) {
    if (!configured()) return handoff();
    const charge = await ledger.reserve(expected, "reply", true);
    if (!charge.ready) return handoff();
    try {
      text = await writeReply(
        row.incoming.body,
        p.offer,
        (await brand.profile()).voiceSummary || "",
        send,
      );
      if (!(await ledger.finishReply(expected, expected))) return handoff();
    } catch {
      await ledger.finish(expected);
      return handoff();
    }
  }
  if (!text) return handoff();
  const status = await store.reply(
    key,
    rev,
    expected,
    rule,
    p.offer.id + ":" + p.offer.updatedAt.toISOString(),
    text,
    true,
    send,
  );
  if (status === "invalid" || status === "stale") return handoff();
  if (
    status === "sent" &&
    p.comment &&
    r.acknowledge &&
    process.env.INSTAGRAM_PUBLIC_REPLIES === "true"
  ) {
    await store.reply(
      key,
      rev + 1,
      expected,
      rule,
      p.offer.id + ":" + p.offer.updatedAt.toISOString(),
      "",
      true,
      send,
      true,
    );
  }
  return status;
}
export async function runJob(job: Work, send: typeof fetch = fetch) {
  const result = await handle(job, send);
  if (result !== "later")
    await scopedDb(job.actor, job.workspace).run((tx) =>
      tx.execute(sql`delete from reply_work where message=${job.message_id}`),
    );
  return result;
}
export async function syncDaily() {
  if (process.env.INSTAGRAM_INSIGHTS !== "true") return;
  const list = await db.execute<{
    workspace: string;
    actor: string;
    account_id: string;
  }>(sql`select * from daily_insights()`);
  for (const a of list.rows)
    try {
      await syncInsights(a.actor, a.workspace, a.account_id);
    } catch {
      console.warn("Account sync deferred");
      process.exitCode = 1;
    }
}
