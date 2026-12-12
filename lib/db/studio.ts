import { scopedDb } from "./scoped";
import { profiles, offers, designs } from "./schema";
import { eq, and, desc } from "drizzle-orm";
import { brandSchema } from "../brand";
export function studio(userId: string, workspaceId: string) {
  const { run, profile } = scopedDb(userId, workspaceId);
  return {
    run,
    profile,
    offers: () =>
      run((tx) =>
        tx
          .select()
          .from(offers)
          .where(
            and(
              eq(offers.workspaceId, workspaceId),
              eq(offers.archived, false),
            ),
          )
          .orderBy(desc(offers.createdAt)),
      ),
    design: () =>
      run(
        async (tx) =>
          (
            await tx
              .select()
              .from(designs)
              .where(
                and(
                  eq(designs.workspaceId, workspaceId),
                  eq(designs.active, true),
                ),
              )
          )[0] ?? null,
      ),
    save: async (input: unknown) => {
      const { answers, revision, learnEdits, aboutEnabled } =
        brandSchema.parse(input);
      const { pillars, platforms, audienceStage, ...rest } = answers;
      const list = (s: string) =>
        s
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);
      return run(async (tx) => {
        const [r] = await tx
          .update(profiles)
          .set({
            ...rest,
            learnEdits,
            aboutEnabled,
            pillars: list(pillars),
            platforms: list(platforms),
            audienceStage:
              audienceStage === ""
                ? null
                : (audienceStage as typeof profiles.$inferSelect.audienceStage),
            revision: revision + 1,
          })
          .where(
            and(
              eq(profiles.workspaceId, workspaceId),
              eq(profiles.revision, revision),
            ),
          )
          .returning({ revision: profiles.revision });
        return r?.revision ?? null;
      });
    },
  };
}
