import { createHash } from "node:crypto";
import { recordKey, type ImportRow } from "../post-import";
import { scopedDb } from "./scoped";
import { matchesObserved, type EditRequest } from "../measurements";
import { instagram, pieces, results } from "./schema";
import {
  and,
  eq,
  inArray,
  desc,
  isNull,
  sql,
  getTableColumns,
} from "drizzle-orm";
const { history, ...resultColumns } = getTableColumns(results);
const accountResults = (account?: string) =>
  account
    ? sql`(${results.sourceConnection}::text=${account} or starts_with(${results.external},${"recorded:" + account + ":"}))`
    : undefined;
export function planning(user: string, id: string) {
  const { run } = scopedDb(user, id);
  const visible = and(
    eq(pieces.workspaceId, id),
    eq(pieces.archived, false),
    inArray(pieces.kind, ["carousel", "reel"]),
  );
  return {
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
          .select({
            id: pieces.id,
            version: pieces.version,
            title: pieces.title,
            review: pieces.review,
            story: sql<boolean>`coalesce(${pieces.data}->>'story','false')='true'`,
            style: sql<
              import("../ai/model").Draft["style"]
            >`${pieces.data}->'style'`,
            avatarId: sql<string | null>`${pieces.data}->>'avatarId'`,
            offerId: sql<string | null>`${pieces.data}->>'offerId'`,
            platform: sql<string>`${pieces.data}->>'platform'`,
            kind: pieces.kind,
            intent: pieces.intent,
            scheduledFor: pieces.scheduledFor,
            zone: pieces.zone,
          })
          .from(pieces)
          .where(
            and(
              visible,
              account ? sql`${pieces.data}->>'brandId'=${account}` : undefined,
            ),
          )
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
    ) =>
      run(async (tx) => {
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
    stats: (account?: string) =>
      run((tx) =>
        tx
          .select(resultColumns)
          .from(results)
          .where(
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
            ),
          )
          .orderBy(desc(results.published))
          .limit(200),
      ),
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
