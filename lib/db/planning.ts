import { scopedDb } from "./scoped";
import { pieces, results } from "./schema";
import { and, eq, inArray, desc, isNull, sql } from "drizzle-orm";
export function planning(user: string, id: string) {
  const { run } = scopedDb(user, id);
  const visible = and(
    eq(pieces.workspaceId, id),
    eq(pieces.archived, false),
    inArray(pieces.kind, ["carousel", "reel"]),
  );
  return {
    backlog: (account?: string) =>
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
          })
          .from(pieces)
          .where(
            and(
              visible,
              account ? sql`${pieces.data}->>'brandId'=${account}` : undefined,
            ),
          )
          .orderBy(desc(pieces.createdAt))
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
          .select()
          .from(results)
          .where(
            and(
              eq(results.workspaceId, id),
              account
                ? sql`(${results.sourceConnection}::text=${account} or starts_with(${results.external},${"recorded:" + account + ":"}))`
                : undefined,
            ),
          )
          .orderBy(desc(results.published))
          .limit(200),
      ),
    add: (
      values: Omit<
        typeof results.$inferInsert,
        "workspaceId" | "createdAt" | "id"
      >,
    ) =>
      run(async (tx) => {
        await tx.insert(results).values({ ...values, workspaceId: id });
      }),
    remove: (key: string) =>
      run(async (tx) => {
        await tx
          .delete(results)
          .where(and(eq(results.workspaceId, id), eq(results.id, key)));
      }),
  };
}
