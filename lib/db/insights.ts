import { sql } from "drizzle-orm";
import { db } from "./scoped";
import { syncInsights } from "./health";

type Due = { workspace: string; actor: string; account_id: string };

// The private worker and the scheduled Vercel route share this queue.
// Stop claiming accounts before a serverless timeout. Untouched rows remain due.
export async function syncDaily(stopAt = Infinity) {
  if (process.env.INSTAGRAM_INSIGHTS !== "true") return;
  const list = await db.execute<Due>(sql`select * from daily_insights()`);
  await syncBatch(list.rows, stopAt, syncInsights);
}
export async function syncBatch(
  accounts: Due[],
  stopAt: number,
  sync: typeof syncInsights,
) {
  let failed = false;
  for (const a of accounts) {
    if (Date.now() >= stopAt) break;
    try {
      const status = await sync(a.actor, a.workspace, a.account_id);
      if (status !== "wait" && !status.startsWith("synced&")) failed = true;
    } catch {
      failed = true;
    }
  }
  if (failed) throw Error("One or more Instagram imports failed");
}
