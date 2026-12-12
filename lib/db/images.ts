import { images, profiles } from "./schema";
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
        await tx.delete(images).where(one(key));
      }),
    add: (label: string, folder: string, pixels: Buffer) =>
      run(async (tx) => {
        await tx
          .select({ id: profiles.id })
          .from(profiles)
          .where(eq(profiles.workspaceId, id))
          .for("update");
        const [total] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(images)
          .where(owned);
        if (total.count >= 100) return false;
        await tx
          .insert(images)
          .values({ workspaceId: id, label, folder, pixels });
        return true;
      }),
  };
}
