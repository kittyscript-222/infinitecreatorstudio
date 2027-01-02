import { reportSize, type reportQuery } from "../report-query";
import { createHash } from "node:crypto";
import { recordKey, type ImportRow } from "../post-import";
import { scopedDb } from "./scoped";
import { matchesObserved, type EditRequest } from "../measurements";
import { instagram, pieces, results } from "./schema";
import {
  and,
  or,
  eq,
  inArray,
  desc,
  gt,
  lt,
  gte,
  ne,
  notInArray,
  count,
  isNull,
  sql,
  getTableColumns,
} from "drizzle-orm";
const { history, ...resultColumns } = getTableColumns(results);
const accountResults = (account?: string) =>
  account
    ? sql`(${results.sourceConnection}::text=${account} or starts_with(${results.external},${"recorded:" + account + ":"}))`
    : undefined;
const slotColumns = {
  story: sql<boolean>`coalesce((${pieces.data}->>'story')='true',false)`,
  palette: sql<string[] | null>`${pieces.data}->'style'->'palette'`,

  id: pieces.id,
  version: pieces.version,
  title: pieces.title,
  review: pieces.review,
  platform: sql<string>`coalesce(${pieces.data}->>'platform','Instagram')`,
  kind: pieces.kind,
  intent: pieces.intent,
  scheduledFor: pieces.scheduledFor,
  zone: pieces.zone,
};
const cardColumns = {
  ...slotColumns,
  style: sql<import("../ai/model").Draft["style"]>`${pieces.data}->'style'`,
  avatarId: sql<string | null>`${pieces.data}->>'avatarId'`,
  offerId: sql<string | null>`${pieces.data}->>'offerId'`,
};
export function planning(user: string, id: string) {
  const { run } = scopedDb(user, id);
  const visible = and(
    eq(pieces.workspaceId, id),
    eq(pieces.archived, false),
    inArray(pieces.kind, ["carousel", "reel"]),
  );
  const scope = (account?: string) =>
    and(
      visible,
      account ? sql`${pieces.data}->>'brandId'=${account}` : undefined,
    );
  const resultScope = (account?: string) =>
    and(
      eq(results.workspaceId, id),
      // Prefer the live measurements when the same Instagram media ID
      // also appears in a historical export.
      sql`not exists (select 1 from post_results live
                  where live.workspace_id=${results.workspaceId}
                    and ${results.external} like 'recorded:%:csv:ig:%'
                    and live.external=substring(${results.external} from '(ig:[0-9]+)$')
                    and live.source_connection is not null
                    and (${results.sourceConnection} is null or live.source_connection=${results.sourceConnection}))`,
      accountResults(account),
    );
  return {
    dashboard: (now: Date, account?: string) =>
      run(async (tx) => {
        const where = scope(account);
        const drafts = await tx
          .select(cardColumns)
          .from(pieces)
          .where(
            and(
              where,
              isNull(pieces.scheduledFor),
              inArray(pieces.review, ["draft", "changes"]),
            ),
          )
          .orderBy(desc(pieces.updatedAt), desc(pieces.id))
          .limit(3);
        const approved = and(
          isNull(pieces.scheduledFor),
          eq(pieces.review, "approved"),
        );
        const totals = await tx
          .select({
            intent: pieces.intent,
            n: count(),
            future: sql<number>`count(*) filter(where ${gt(pieces.scheduledFor, now)})::int`,
            undated: sql<number>`count(*) filter(where ${approved})::int`,
            first: sql<
              string | null
            >`min(${pieces.id}::text) filter(where ${approved})`,
          })
          .from(pieces)
          .where(where)
          .groupBy(pieces.intent);
        const end = new Date(now);
        end.setUTCHours(0, 0, 0, 0);
        end.setUTCDate(end.getUTCDate() + 7);
        const day = sql<string>`to_char(${pieces.scheduledFor} at time zone 'UTC','YYYY-MM-DD')`;
        const week = await tx
          .select({
            date: day,
            n: count(),
            first: sql<string>`(array_agg(${pieces.id} order by ${pieces.scheduledFor},${pieces.id}))[1]`,
          })
          .from(pieces)
          .where(
            and(
              where,
              gt(pieces.scheduledFor, now),
              lt(pieces.scheduledFor, end),
            ),
          )
          .groupBy(day);
        return {
          drafts,
          week,
          totals,
          total: totals.reduce((n, r) => n + r.n, 0),
          planned: totals.reduce((n, r) => n + r.future, 0),
          approved: totals.reduce((n, r) => n + r.undated, 0),
          firstApproved: totals.find((r) => r.first)?.first,
        };
      }),
    // Include adjacent grid days and all time zones. Use a stable cursor for ties.
    monthPage: (month: string, account?: string, after?: string) =>
      run(async (tx) => {
        const start = new Date(month + "-01T00:00:00Z");
        const end = new Date(start);
        end.setUTCMonth(end.getUTCMonth() + 1);
        start.setUTCDate(start.getUTCDate() - 8);
        end.setUTCDate(end.getUTCDate() + 8);
        const rows = await tx
          .select(slotColumns)
          .from(pieces)
          .where(
            and(
              scope(account),
              gte(pieces.scheduledFor, start),
              lt(pieces.scheduledFor, end),
              after ? gt(pieces.id, after) : undefined,
            ),
          )
          .orderBy(pieces.id)
          .limit(251);
        return {
          rows: rows.slice(0, 250),
          after: rows.length > 250 ? rows[249].id : undefined,
        };
      }),
    occupied: (account?: string) =>
      run(async (tx) =>
        (
          await tx
            .selectDistinct({
              day: sql<string>`to_char(${pieces.scheduledFor} at time zone 'UTC','YYYY-MM-DD')`,
            })
            .from(pieces)
            .where(
              and(
                visible,
                sql`${pieces.scheduledFor} is not null`,
                account
                  ? sql`${pieces.data}->>'brandId'=${account}`
                  : undefined,
              ),
            )
        ).map((r) => r.day),
      ),
    campaignDrafts: (ids: string[], account?: string) =>
      run((tx) =>
        tx
          .select({ id: pieces.id, data: pieces.data, review: pieces.review })
          .from(pieces)
          .where(
            and(
              visible,
              inArray(pieces.id, ids),
              account ? sql`${pieces.data}->>'brandId'=${account}` : undefined,
            ),
          ),
      ),
    backlog: (account?: string, selected?: string) =>
      run((tx) =>
        tx
          .select(slotColumns)
          .from(pieces)
          .where(scope(account))
          .orderBy(
            // Keep an explicitly requested draft in the bounded planner list.
            ...(selected ? [desc(eq(pieces.id, selected))] : []),
            desc(pieces.updatedAt),
            desc(pieces.id),
          )
          .limit(500),
      ),
    move: (
      key: string,
      version: number,
      old: Date | null,
      next: Date | null,
      zone: string,
      account?: string,
      acknowledged?: string[],
    ) =>
      run(async (tx) => {
        if (next && acknowledged) {
          // Serialize the overlap check with other planner writes in this workspace.
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${"planner:" + id},0))`,
          );
          const [other] = await tx
            .select({ id: pieces.id })
            .from(pieces)
            .where(
              and(
                scope(account),
                ne(pieces.id, key),
                gt(pieces.scheduledFor, new Date(next.getTime() - 900000)),
                lt(pieces.scheduledFor, new Date(next.getTime() + 900000)),
                acknowledged.length
                  ? notInArray(pieces.id, acknowledged)
                  : undefined,
              ),
            )
            .limit(1);
          if (other) return "overlap" as const;
        }
        const [row] = await tx
          .update(pieces)
          .set({ scheduledFor: next, zone: next ? zone : null })
          .where(
            and(
              visible,
              account ? sql`${pieces.data}->>'brandId'=${account}` : undefined,
              eq(pieces.id, key),
              eq(pieces.version, version),
              old ? eq(pieces.scheduledFor, old) : isNull(pieces.scheduledFor),
            ),
          )
          .returning({ id: pieces.id });
        return !!row;
      }),
    forecastHistory: (
      account: string | undefined,
      channel: string,
      format: string,
    ) =>
      run((tx) =>
        tx
          .select({
            id: results.id,
            title: results.title,
            published: results.published,
            updatedAt: results.updatedAt,
            history: results.history,
            reach: results.reach,
            likes: results.likes,
            comments: results.comments,
            saves: results.saves,
            shares: results.shares,
          })
          .from(results)
          .where(
            and(
              resultScope(account),
              account
                ? undefined
                : and(
                    isNull(results.sourceConnection),
                    or(
                      isNull(results.external),
                      sql`starts_with(${results.external},'recorded:workspace:')`,
                    ),
                  ),
              eq(results.platform, channel),
              eq(results.format, format),
              sql`${results.published} between now()-interval '365 days' and now()-interval '24 hours'`,
            ),
          )
          .orderBy(desc(results.published), results.id)
          .limit(200),
      ),
    postingActivity: (now: Date, account?: string) =>
      run(async (tx) => {
        // Fetch the bounded week independently of the recent-post list's 200-row cap.
        const span = 8 * 86400000;
        const done = await tx
          .select({ at: results.published })
          .from(results)
          .where(
            and(
              resultScope(account),
              gte(results.published, new Date(+now - span)),
              lt(results.published, new Date(+now + 1)),
            ),
          );
        const upcoming = await tx
          .select({ at: pieces.scheduledFor })
          .from(pieces)
          .where(
            and(
              scope(account),
              gt(pieces.scheduledFor, now),
              lt(pieces.scheduledFor, new Date(+now + span)),
            ),
          );
        return {
          published: done.map((r) => r.at),
          planned: upcoming.flatMap((r) => (r.at ? [r.at] : [])),
        };
      }),
    stats: (account?: string, includeId?: string) =>
      run((tx) =>
        tx
          .select(resultColumns)
          .from(results)
          .where(resultScope(account))
          .orderBy(
            ...(includeId ? [desc(eq(results.id, includeId))] : []),
            desc(results.published),
            results.id,
          )
          .limit(200),
      ),
    performance: (
      query: ReturnType<typeof reportQuery>,
      account?: string,
      pending: string[] = [],
    ) =>
      run(async (tx) => {
        const scope = resultScope(account);
        const importedId = sql<string>`substring(${results.external} from ':csv:(ig:[0-9]+)$')`;
        const covered = new Set(
          pending.length
            ? (
                await tx
                  .select({ external: results.external, imported: importedId })
                  .from(results)
                  .where(
                    and(
                      scope,
                      or(
                        and(
                          eq(results.supplemented, true),
                          inArray(results.external, pending),
                        ),
                        inArray(importedId, pending),
                      ),
                    ),
                  )
              ).map((r) => r.imported ?? r.external)
            : [],
        );
        const missing = pending.filter((key) => !covered.has(key));
        const eligible = and(
          scope,
          gt(results.reach, 0),
          missing.length
            ? or(
                isNull(results.external),
                notInArray(results.external, missing),
              )
            : undefined,
        );
        const { channel, goal, q, start, end, days, sort } = query;
        const sum = (
          column:
            | typeof results.likes
            | typeof results.comments
            | typeof results.shares
            | typeof results.saves
            | typeof results.reach,
        ) => sql<number>`coalesce(sum(${column}),0)`.mapWith(Number);
        const [benchmark] = await tx
          .select({
            count: count(),
            formats: sql<
              string[]
            >`array_agg(distinct ${results.format} order by ${results.format})`,
            reach: sum(results.reach),
            likes: sum(results.likes),
            shares: sum(results.shares),
            comments: sum(results.comments),
            saves: sum(results.saves),
          })
          .from(results)
          .where(eligible);
        const choices = benchmark.formats ?? [];
        const format = choices.includes(query.format) ? query.format : "";
        // Rank before filtering so the same post always has the same benchmark.
        const rate = sql`100::float8*(${results.likes}::float8+${results.saves}+${results.comments}+${results.shares})/nullif(${results.reach},0)`;
        const ranked = tx
          .select({
            ...resultColumns,
            position: sql<number>`rank() over(order by ${rate} desc)::int`.as(
              "position",
            ),
            engagement: sql<number>`${rate}`.as("engagement"),
          })
          .from(results)
          .where(eligible)
          .as("ranked");
        const matches = (
          r: Pick<
            typeof results | typeof ranked,
            "format" | "intent" | "platform" | "title"
          >,
        ) =>
          and(
            format ? eq(r.format, format) : undefined,
            channel ? eq(r.platform, channel) : undefined,
            goal ? eq(r.intent, goal) : undefined,
            q ? sql`strpos(lower(${r.title}),lower(${q}::text))>0` : undefined,
          );
        const dates = (r: Pick<typeof results | typeof ranked, "published">) =>
          and(
            query.invalidDates ? sql`false` : undefined,
            start ? gte(r.published, start) : undefined,
            end ? lt(r.published, end) : undefined,
          );
        const [{ matched }] = await tx
          .select({ matched: count() })
          .from(results)
          .where(and(eligible, matches(results), dates(results)));
        const batch = Math.max(
          1,
          Math.min(query.batch, Math.ceil(matched / reportSize)),
        );
        const metric = {
          recent: ranked.published,
          rank: ranked.engagement,
          likes: ranked.likes,
          comments: ranked.comments,
          saves: ranked.saves,
          shares: ranked.shares,
          reach: ranked.reach,
          savesRate: sql`${ranked.saves}::float8/${ranked.reach}`,
          sharesRate: sql`${ranked.shares}::float8/${ranked.reach}`,
          commentsRate: sql`${ranked.comments}::float8/${ranked.reach}`,
        }[sort];
        const rows = matched
          ? await tx
              .select()
              .from(ranked)
              .where(and(matches(ranked), dates(ranked)))
              .orderBy(
                desc(metric),
                desc(ranked.engagement),
                desc(ranked.published),
                ranked.id,
              )
              .offset((batch - 1) * reportSize)
              .limit(reportSize)
          : [];
        const previous =
          days && start && matched && matched <= reportSize
            ? await tx
                .select(resultColumns)
                .from(results)
                .where(
                  and(
                    eligible,
                    matches(results),
                    gte(results.published, new Date(+start - days * 86400000)),
                    lt(results.published, start),
                  ),
                )
                .limit(reportSize + 1)
            : [];
        return {
          rows,
          covered,
          benchmark,
          choices,
          format,
          matched,
          batch,
          previous: previous.length > reportSize ? [] : previous,
        };
      }),
    changes: (ids: string[], account?: string) =>
      run((tx) =>
        tx
          .select({ id: results.id, history, revision: results.revision })
          .from(results)
          .where(
            and(
              eq(results.workspaceId, id),
              accountResults(account),
              inArray(results.id, ids),
            ),
          ),
      ),
    measure: (request: EditRequest, account?: string) =>
      run(async (tx, role) => {
        if (request.type === "edit") {
          const [row] = await tx
            .update(results)
            .set({ ...request.counts, updatedAt: new Date() })
            .where(
              and(
                eq(results.workspaceId, id),
                accountResults(account),
                eq(results.id, request.id),
                eq(results.revision, request.revision),
                sql`(${results.external} is null or starts_with(${results.external},'recorded:') or (${results.supplemented} and ${role} <> 'member'))`,
              ),
            )
            .returning({ id: results.id });
          return !!row;
        }
        if (role === "member" || (account && request.connection !== account))
          return false;
        // Lock in the same order as the automatic importer. Only actual pending
        // posts can be completed, and existing provider measurements are immutable.
        const [source] = await tx
          .select({ posts: instagram.unranked })
          .from(instagram)
          .where(
            and(
              eq(instagram.id, request.connection),
              eq(instagram.workspaceId, id),
            ),
          )
          .for("update");
        const post = source?.posts.find((p) => p.external === request.external);
        if (!post || !matchesObserved(post, request.counts)) return false;
        const values = {
          ...request.counts,
          workspaceId: id,
          sourceConnection: request.connection,
          external: post.external,
          title: post.title,
          permalink: post.permalink,
          published: new Date(post.published),
          platform: "Instagram",
          format: post.format ?? request.format,
          intent: "Unclassified",
          supplemented: true,
        };
        const [saved] = await tx
          .insert(results)
          .values(values)
          .onConflictDoUpdate({
            target: [results.workspaceId, results.external],
            set: {
              ...request.counts,
              supplemented: true,
              updatedAt: new Date(),
            },
            setWhere: and(
              eq(results.sourceConnection, request.connection),
              eq(results.supplemented, false),
            ),
          })
          .returning({ id: results.id });
        return !!saved;
      }),
    add: (
      values: Omit<
        typeof results.$inferInsert,
        "workspaceId" | "createdAt" | "id"
      >,
    ) =>
      run(async (tx) => {
        await tx.insert(results).values({ ...values, workspaceId: id });
      }),
    importPosts: (rows: ImportRow[], account?: string) =>
      run(async (tx) => {
        const prefix = "recorded:" + (account ?? "workspace") + ":csv:";
        const values = rows.map((row) => {
          const {
            title,
            published,
            format,
            platform,
            likes,
            comments,
            shares,
            saves,
            reach,
          } = row;
          const key =
            row.postId && platform === "Instagram"
              ? "ig:" + row.postId
              : createHash("sha256").update(recordKey(row)).digest("hex");
          return {
            workspaceId: id,
            external: prefix + key,
            sourceConnection:
              account && !account.startsWith("manual:") ? account : null,
            title,
            published: new Date(published),
            format,
            platform,
            intent: "Unclassified",
            likes,
            comments,
            shares,
            saves,
            reach,
          };
        });
        await tx
          .insert(results)
          .values(values)
          .onConflictDoUpdate({
            target: [results.workspaceId, results.external],
            set: {
              title: sql`excluded.title`,
              published: sql`excluded.published`,
              format: sql`excluded.format`,
              likes: sql`excluded.likes`,
              comments: sql`excluded.comments`,
              saves: sql`excluded.saves`,
              shares: sql`excluded.shares`,
              reach: sql`excluded.reach`,
              updatedAt: new Date(),
            },
          });
      }),
    remove: (key: string, account?: string, revision?: number) =>
      run(async (tx) => {
        await tx
          .delete(results)
          .where(
            and(
              eq(results.workspaceId, id),
              accountResults(account),
              revision ? eq(results.revision, revision) : undefined,
              eq(results.id, key),
            ),
          );
      }),
  };
}
