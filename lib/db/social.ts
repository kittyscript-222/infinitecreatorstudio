import { digest, scopedDb } from "./scoped";
import { oauthStates, instagram } from "./schema";
import { randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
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
    list: () =>
      run((tx) =>
        tx
          .select({
            id: instagram.id,
            account: instagram.account,
            handle: instagram.handle,
            problem: instagram.problem,
            sync: instagram.sync,
            expires: instagram.expires,
          })
          .from(instagram)
          .where(owned),
      ),
    connect: (data: {
      account: string;
      handle: string;
      sealed: string;
      expires: Date;
    }) =>
      run(async (tx) => {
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
              retry: null,
              problem: false,
            })
            .where(and(owned, eq(instagram.id, old.id)));
          return true;
        }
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
    token: (account: string) =>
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
                  gt(instagram.expires, new Date()),
                ),
              )
          )[0]?.sealed,
      ),
    disconnect: (account: string) =>
      run(async (tx) => {
        await tx
          .delete(instagram)
          .where(and(owned, eq(instagram.account, account)));
        await tx.delete(oauthStates).where(self);
      }),
  };
}
