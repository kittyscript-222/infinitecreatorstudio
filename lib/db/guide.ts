import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { guideProfile } from "../guide-profile";
import { writeGuideProfile } from "./guide-profile";
import { brainInTransaction } from "./intelligence";
import { brain } from "../intelligence";
import { customerInput } from "../customers";
import { profiles, customers } from "./schema";
import { scopedDb } from "./scoped";

const text = z.string().trim().min(1).max(2000);
const brand = z
  .strictObject({
    niche: text,
    offerSummary: text,
    pillars: z
      .array(text)
      .min(1)
      .max(100)
      .refine((a) => a.join(", ").length <= 2000),
    audienceSummary: text,
    audienceName: text,
    audienceSituation: text,
    audiencePain: text,
    audienceTried: text,
    audienceDesire: text,
    audienceWords: text,
    audienceObjections: text,
    audienceStage: customerInput.shape.answers.shape.stage,
    storyOrigin: text,
    storyMoments: text,
    storyDetails: text,
    voiceSamples: text,
    voiceSummary: text,
  })
  .partial();
const input = z.strictObject({
  workspaceId: z.uuid(),
  userId: z.uuid(),
  revision: z.int().nonnegative(),
  brand: brand.optional(),
  customer: customerInput.optional(),
  brain: z
    .strictObject({
      account: z.string().nullable(),
      revision: z.int().nonnegative(),
      kitRevision: z.int().nonnegative().optional(),
      profile: guideProfile.optional(),
      notes: brain
        .pick({
          audience: true,
          language: true,
          stories: true,
          beliefs: true,
          avoid: true,
          objections: true,
          styleNotes: true,
          research: true,
          researchLinks: true,
          guideDesign: true,
        })
        .partial()
        .strict()
        .refine(
          (v) =>
            (v.researchLinks == null || !!v.research) &&
            Object.values(v).every(Boolean),
        ),
    })
    .optional(),
});
class Conflict extends Error {}
const version = { id: customers.id, revision: customers.revision };

export async function integrateGuide(
  userId: string,
  workspaceId: string,
  value: unknown,
  activeAccount: string | null = null,
) {
  const parsed = input.safeParse(value);
  if (!parsed.success)
    return {
      error: "Check the length and format of the brand and customer fields.",
    };
  const data = parsed.data;
  if (
    (data.brand &&
      !data.brain?.profile &&
      !Object.values(data.brand).some(Boolean)) ||
    (data.brain &&
      !data.brain.profile &&
      !Object.keys(data.brain.notes).length) ||
    (!data.brand &&
      (data.brain?.profile ||
        data.customer ||
        !data.brain ||
        Object.keys(data.brain.notes).some(
          (k) => !["research", "researchLinks", "guideDesign"].includes(k),
        )))
  )
    return { error: "Check your Brand Brain selections." };
  if (
    data.brain?.kitRevision != null &&
    (!activeAccount || !data.brain.notes.guideDesign)
  )
    return { error: "Choose a profile and design." };
  if (data.workspaceId !== workspaceId || data.userId !== userId)
    return { error: "Your account or workspace changed. Reload the Guide." };
  if (data.brain && data.brain.account !== activeAccount)
    return {
      error:
        "Your Studio profile changed. Reload the Guide and check the destination.",
    };
  try {
    return await scopedDb(userId, workspaceId).run(async (tx, role) => {
      if (role === "member")
        return {
          error: "Only workspace managers can update the shared brand.",
        };
      if (data.brand) {
        const [updated] = await tx
          .update(profiles)
          .set({ ...data.brand, revision: data.revision + 1 })
          .where(
            and(
              eq(profiles.workspaceId, workspaceId),
              eq(profiles.revision, data.revision),
            ),
          )
          .returning({ revision: profiles.revision });
        if (!updated)
          throw new Conflict(
            "Brand Voice changed. Reload and review it before sending again.",
          );
      }
      let brainRevision: number | undefined, kitRevision: number | undefined;
      if (data.brain) {
        const store = brainInTransaction(
          tx,
          role,
          workspaceId,
          activeAccount ?? undefined,
        );
        const current = await store.read();
        const conflict =
          "Brand Brain changed. Reload the Guide and review your import. No fields were saved.";
        if (current.revision !== data.brain.revision)
          throw new Conflict(conflict);
        // The import has no authority to enable AI sharing or change learning preferences.
        const merged = brain.parse({
          goal: "Engagement",
          useAI: false,
          audience: "",
          language: "",
          stories: "",
          beliefs: "",
          avoid: "",
          objections: "",
          ...current.value,
          ...(data.brain.notes.research ? { researchLinks: [] } : {}),
          ...data.brain.notes,
        });
        if (!(await store.save(merged, current.revision)))
          throw new Conflict(conflict);
        if (data.brain.profile)
          await writeGuideProfile(
            tx,
            workspaceId,
            activeAccount ?? undefined,
            data.brain.profile,
          );
        brainRevision = current.revision + 1;
        const design = data.brain.notes.guideDesign,
          rev = data.brain.kitRevision;
        if (design && rev != null && activeAccount) {
          const [paper, ink, accent] = design.palette;
          const value = JSON.stringify({
            ...design,
            systemText: `Use ${design.fonts} headings and matching body type. Background ${paper}, text ${ink}. Reserve ${accent} for rules and emphasis. Use generous margins and one idea per slide.`,
          });
          const updated = await tx.execute<{ revision: number }>(
            rev === 0
              ? sql`insert into account_kits(workspace_id,brand,kit) values(${workspaceId},${activeAccount},jsonb_build_object('design',${value}::jsonb,'voice','','reader','')) on conflict do nothing returning revision`
              : sql`update account_kits set kit=jsonb_build_object('voice','','reader','') || kit || jsonb_build_object('design',${value}::jsonb), revision=revision+1 where workspace_id=${workspaceId} and brand=${activeAccount} and revision=${rev} returning revision`,
          );
          kitRevision = updated.rows[0]?.revision;
          if (!kitRevision)
            throw new Conflict(
              "The design changed. Reload and review it again. No changes saved.",
            );
        }
      }
      const receipt = {
        revision: data.revision + (data.brand ? 1 : 0),
        brainRevision,
        kitRevision,
      };
      if (!data.customer) return { ...receipt, customer: null };
      const { name, id, revision, answers } = data.customer;
      if (!id) {
        const [customer] = await tx
          .insert(customers)
          .values({ workspaceId, name, answers })
          .returning(version);
        return { ...receipt, customer };
      }
      // Keep exclusions and objection handling entered directly in Studio.
      const scope = and(
        eq(customers.id, id),
        eq(customers.workspaceId, workspaceId),
        eq(customers.archived, false),
        eq(customers.revision, revision),
      );
      const [prior] = await tx
        .select({ answers: customers.answers })
        .from(customers)
        .where(scope)
        .for("update");
      if (!prior)
        throw new Conflict(
          "The customer changed in Studio. Review the Customer Profile before linking again.",
        );
      const [customer] = await tx
        .update(customers)
        .set({
          name,
          revision: revision + 1,
          answers: {
            ...prior.answers,
            who: answers.who,
            day: answers.day || prior.answers.day,
            problem: answers.problem,
            desire: answers.desire,
            tried: answers.tried || prior.answers.tried,
            language: answers.language,
            stage: data.brand?.audienceStage ?? prior.answers.stage,
          },
        })
        .where(scope)
        .returning(version);
      if (!customer)
        throw new Conflict("Customer changed. No fields were saved.");
      return { ...receipt, customer };
    });
  } catch (error) {
    if (error instanceof Conflict) return { error: error.message };
    if ((error as { cause?: { code?: string } }).cause?.code === "23505")
      return {
        error:
          "A customer already uses this name. Choose another profile name. No fields were saved.",
      };
    throw error;
  }
}
