import { reportFailure } from "../failures";
import { and, eq, sql, lt, isNull, or, gt } from "drizzle-orm";
import {
  config,
  InsightError,
  insights,
  openToken,
  refreshToken,
  seal,
} from "../instagram";
import { instagram, results } from "./schema";
import { scopedDb } from "./scoped";
export async function syncInsights(
  user: string,
  id: string,
  account: string,
  send: typeof fetch = fetch,
) {
  const c = config();
  if (!c || process.env.INSTAGRAM_INSIGHTS !== "true") return "disabled";
  const { run } = scopedDb(user, id),
    where = and(eq(instagram.workspaceId, id), eq(instagram.account, account));
  const [a] = await run((tx) =>
    tx
      .update(instagram)
      .set({ sync: new Date() })
      .where(
        and(
          where,
          gt(instagram.expires, new Date()),
          or(
            isNull(instagram.sync),
            lt(instagram.sync, new Date(Date.now() - 300000)),
          ),
        ),
      )
      .returning(),
  );
  if (!a) return "wait";
  const sameConnection = and(
    where,
    eq(instagram.id, a.id),
    eq(instagram.sealed, a.sealed),
  );
  let phase = "access";
  try {
    const token = openToken(a.sealed, c.key, id + ":" + account);
    phase = "temporary";
    const { rows, skipped, unranked, limited, denied } = await insights(
      c,
      token,
      send,
    );
    phase = "storage";
    return await run(async (tx) => {
      const updated = await tx
        .update(instagram)
        .set({
          insightsAt: new Date(),
          unranked,
          insightsIssue: denied ? "permissions" : limited ? "partial" : null,
        })
        .where(sameConnection)
        .returning({ id: instagram.id });
      if (!updated.length) return "failed";
      if (rows.length)
        await tx
          .insert(results)
          .values(
            rows.map((row) => ({
              ...row,
              workspaceId: id,
              sourceConnection: a.id,
            })),
          )
          .onConflictDoUpdate({
            target: [results.workspaceId, results.external],
            set: {
              title: sql`excluded.title`,
              supplemented: false,
              permalink: sql`excluded.permalink`,
              format: sql`excluded.format`,
              published: sql`excluded.published`,
              reach: sql`excluded.reach`,
              likes: sql`excluded.likes`,
              saves: sql`excluded.saves`,
              shares: sql`excluded.shares`,
              comments: sql`excluded.comments`,
              updatedAt: new Date(),
            },
            setWhere: eq(results.sourceConnection, a.id),
          });
      return "synced&count=" + rows.length + "&skipped=" + skipped;
    });
  } catch (error) {
    reportFailure("insights.import", error);
    const issue = error instanceof InsightError ? error.issue : phase;
    await run((tx) =>
      tx.update(instagram).set({ insightsIssue: issue }).where(sameConnection),
    );
    return "failed";
  }
}
export async function renew(
  user: string,
  id: string,
  account: string,
  send: typeof fetch = fetch,
) {
  const c = config();
  if (!c) return false;
  const { run } = scopedDb(user, id),
    where = and(eq(instagram.workspaceId, id), eq(instagram.account, account));
  const [a] = await run((tx) =>
    tx
      .update(instagram)
      .set({ retry: new Date(Date.now() + 8 * 3600000) })
      .where(
        and(
          where,
          gt(instagram.expires, new Date()),
          lt(instagram.expires, new Date(Date.now() + 864000000)),
          lt(instagram.refreshed, new Date(Date.now() - 86400000)),
          or(isNull(instagram.retry), lt(instagram.retry, new Date())),
        ),
      )
      .returning(),
  );
  if (!a) return false;
  const scope = id + ":" + account;
  let update: {
    problem: boolean;
    sealed?: string;
    expires?: Date;
    refreshed?: Date;
    retry?: null;
  };
  try {
    const renewed = await refreshToken(openToken(a.sealed, c.key, scope), send);
    update = {
      problem: false,
      sealed: seal(renewed.token, c.key, scope),
      expires: renewed.expires,
      refreshed: new Date(),
      retry: null,
    };
  } catch (failure) {
    reportFailure("instagram.refresh", failure);
    update = { problem: true };
  }
  const changed = await run((tx) =>
    tx
      .update(instagram)
      .set(update)
      .where(and(where, eq(instagram.id, a.id), eq(instagram.sealed, a.sealed)))
      .returning({ id: instagram.id }),
  );
  return !update.problem && changed.length === 1;
}
export async function refreshDue(stopAt = Infinity) {
  const { db } = await import("./scoped");
  const list = await db.execute<{
    account_id: string;
    actor_id: string;
    workspace: string;
  }>(sql`select * from due_refresh()`);
  let failed = false;
  for (const item of list.rows) {
    if (Date.now() >= stopAt) throw Error("Refresh time budget exhausted");
    try {
      if (!(await renew(item.actor_id, item.workspace, item.account_id)))
        failed = true;
    } catch {
      failed = true;
    }
  }
  if (failed) throw Error("Account refresh deferred");
}
