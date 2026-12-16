import { limits } from "./tier";
import { sql, count } from "drizzle-orm";
export class BrandLimitError extends Error {}
import { digest, scopedDb } from "./scoped";
import { oauthStates, instagram, leads, messages } from "./schema";
import { randomBytes } from "node:crypto";
import { and, eq, gt, lte, max, inArray, ne } from "drizzle-orm";
export function social(userId: string, workspaceId: string) {
  const { run } = scopedDb(userId, workspaceId);
  const self = and(
    eq(oauthStates.workspaceId, workspaceId),
    eq(oauthStates.userId, userId),
  );
  const owned = eq(instagram.workspaceId, workspaceId);
  return {
    pendingUntil: () =>
      run(async (tx) => {
        const [attempt] = await tx
          .select({ expires: oauthStates.expires })
          .from(oauthStates)
          .where(and(self, gt(oauthStates.expires, new Date())))
          .limit(1);
        return attempt?.expires;
      }),
    issue: () =>
      run(async (tx) => {
        const state = randomBytes(32).toString("hex");
        await tx.delete(oauthStates).where(self);
        await tx.insert(oauthStates).values({
          workspaceId,
          userId,
          expires: new Date(Date.now() + 600000),
          digest: digest(state),
        });
        return state;
      }),
    consume: (state: string) =>
      run(
        async (tx) =>
          (
            await tx
              .delete(oauthStates)
              .where(
                and(
                  self,
                  eq(oauthStates.digest, digest(state)),
                  gt(oauthStates.expires, new Date()),
                ),
              )
              .returning({ id: oauthStates.id })
          ).length === 1,
      ),
    pendingPosts: (connection?: string) =>
      run(async (tx, role) => {
        if (role === "member") return [];
        const rows = await tx
          .select({
            connection: instagram.id,
            handle: instagram.handle,
            posts: instagram.unranked,
          })
          .from(instagram)
          .where(
            and(owned, connection ? eq(instagram.id, connection) : undefined),
          );
        return rows.flatMap((row) =>
          row.posts.map((p) => ({
            ...p,
            handle: row.handle,
            connection: row.connection,
          })),
        );
      }),
    list: () =>
      run((tx) =>
        tx
          .select({
            id: instagram.id,
            account: instagram.account,
            handle: instagram.handle,
            problem: instagram.problem,
            sync: instagram.sync,
            insightsAt: instagram.insightsAt,
            insightsIssue: instagram.insightsIssue,
            expires: instagram.expires,
          })
          .from(instagram)
          .where(owned),
      ),
    // Only signed deliveries stored for this connection count. Use the
    // database receipt time, never a timestamp supplied by a sender.
    lastDeliveries: (connection?: string) =>
      run(async (tx, role) => {
        if (role === "member") return [];
        return tx
          .select({
            connection: leads.connection,
            channel: messages.channel,
            received: max(messages.createdAt),
          })
          .from(leads)
          .innerJoin(
            messages,
            and(
              eq(leads.id, messages.lead),
              eq(leads.workspaceId, messages.workspaceId),
            ),
          )
          .where(
            and(
              eq(leads.workspaceId, workspaceId),
              connection ? eq(leads.connection, connection) : undefined,
              ne(leads.connection, "practice"),
              eq(messages.state, "inbound"),
              inArray(messages.channel, ["DM", "Comment"]),
            ),
          )
          .groupBy(leads.connection, messages.channel);
      }),
    connect: (
      data: {
        account: string;
        handle: string;
        sealed: string;
        expires: Date;
      },
      manualCount = 0,
    ) =>
      run(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${workspaceId}),hashtext('managed-brands'))`,
        );
        const [old] = await tx
          .select({ id: instagram.id })
          .from(instagram)
          .where(and(owned, eq(instagram.account, data.account)))
          .for("update");
        if (old) {
          await tx
            .update(instagram)
            .set({
              ...data,
              refreshed: new Date(),
              sync: null,
              insightsAt: null,
              insightsIssue: null,
              retry: null,
              problem: false,
            })
            .where(and(owned, eq(instagram.id, old.id)));
          return true;
        }
        const [{ total }] = await tx
          .select({ total: count() })
          .from(instagram)
          .where(owned);
        if (total + manualCount >= (await limits(tx, workspaceId)).brands)
          throw new BrandLimitError();
        return (
          (
            await tx
              .insert(instagram)
              .values({ ...data, workspaceId })
              .onConflictDoNothing()
              .returning({ id: instagram.id })
          ).length === 1
        );
      }),
    // Do not hold a database transaction open while Meta checks the grant.
    // A disconnect or a replacement token during verification wins the race.
    recheck: async (
      id: string,
      verify: (
        account: string,
        sealed: string,
      ) => Promise<{ handle: string; expires: Date } | undefined>,
    ) => {
      const expired = and(
        owned,
        eq(instagram.id, id),
        lte(instagram.expires, new Date()),
      );
      const [previous] = await run((tx) =>
        tx
          .select({ account: instagram.account, sealed: instagram.sealed })
          .from(instagram)
          .where(expired),
      );
      if (!previous) return false;
      const checked = await verify(previous.account, previous.sealed);
      if (!checked || !(checked.expires.getTime() > Date.now())) return false;
      const rows = await run((tx) =>
        tx
          .update(instagram)
          .set({
            ...checked,
            refreshed: new Date(),
            sync: null,
            insightsAt: null,
            insightsIssue: null,
            problem: false,
            retry: null,
          })
          .where(and(expired, eq(instagram.sealed, previous.sealed)))
          .returning({ id: instagram.id }),
      );
      return rows.length === 1;
    },
    token: (account: string, connection?: string) =>
      run(
        async (tx) =>
          (
            await tx
              .select({ sealed: instagram.sealed })
              .from(instagram)
              .where(
                and(
                  owned,
                  eq(instagram.account, account),
                  connection ? eq(instagram.id, connection) : undefined,
                  gt(instagram.expires, new Date()),
                ),
              )
          )[0]?.sealed,
      ),
    disconnect: (account: string, connection?: string) =>
      run(async (tx) => {
        await tx
          .delete(instagram)
          .where(
            and(
              owned,
              eq(instagram.account, account),
              connection ? eq(instagram.id, connection) : undefined,
            ),
          );
        await tx.delete(oauthStates).where(self);
      }),
  };
}
