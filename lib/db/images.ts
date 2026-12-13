import { images, profiles, pieces } from "./schema";
import { and, eq, desc, sql } from "drizzle-orm";
import { scopedDb } from "./scoped";
export function library(user: string, id: string) {
  const { run } = scopedDb(user, id);
  const owned = eq(images.workspaceId, id);
  const one = (key: string) => and(owned, eq(images.id, key));
  return {
    list: () =>
      run((tx) =>
        tx
          .select({ id: images.id, label: images.label, folder: images.folder })
          .from(images)
          .where(owned)
          .orderBy(desc(images.createdAt))
          .limit(100),
      ),
    read: (key: string) =>
      run(
        async (tx) =>
          (
            await tx
              .select({ pixels: images.pixels })
              .from(images)
              .where(one(key))
          )[0]?.pixels,
      ),
    remove: (key: string) =>
      run(async (tx) => {
        await tx
          .select({ id: profiles.id })
          .from(profiles)
          .where(eq(profiles.workspaceId, id))
          .for("update");
        const removed = await tx
          .delete(images)
          .where(one(key))
          .returning({ id: images.id });
        if (removed.length) {
          await tx.execute(
            sql`select set_config('app.review_note','Background removed. Replace the missing image before review.',true)`,
          );
          await tx
            .update(pieces)
            .set({ review: "draft", scheduledFor: null, zone: null })
            .where(
              and(
                eq(pieces.workspaceId, id),
                eq(pieces.archived, false),
                sql`${pieces.data}->'style'->>'photo'=${key}`,
              ),
            );
        }
      }),
    add: (label: string, folder: string, pixels: Buffer, imageId?: string) =>
      run(async (tx) => {
        await tx
          .select({ id: profiles.id })
          .from(profiles)
          .where(eq(profiles.workspaceId, id))
          .for("update");
        if (imageId) {
          const [existing] = await tx
            .select({ id: images.id })
            .from(images)
            .where(one(imageId));
          if (existing) return true;
        }
        const [total] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(images)
          .where(owned);
        if (total.count >= 100) return false;
        await tx
          .insert(images)
          .values({ id: imageId, workspaceId: id, label, folder, pixels });
        return true;
      }),
  };
}
