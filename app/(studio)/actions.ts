"use server";
import { track } from "@/lib/trace";

import { reportFailure, withReference } from "@/lib/failures";
import { UserError } from "@/lib/user-error";
import { designSchema } from "@/lib/design";
import { context } from "@/lib/context";
import { money } from "@/lib/brand";
import { customers, offers, designs, profiles, pieces } from "@/lib/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
export async function saveBrand(id: string, input: unknown) {
  return track("action.actions.saveBrand", async () => {
    const s = await context(id);
    return s.save(input);
  });
}
export async function offerAction(id: string, form: FormData) {
  return track("action.actions.offerAction", async () => {
    const s = await context(id);
    if (s.role === "member")
      return "Ask a workspace owner or admin to change this offer.";
    try {
      const key = z
        .uuid()
        .optional()
        .parse(form.get("id") || undefined);
      await s.run(async (tx) => {
        const values =
          form.get("archive") === "yes" && key
            ? null
            : money.parse(Object.fromEntries(form));
        if (values?.avatarId) {
          const [customer] = await tx
            .select({ id: customers.id })
            .from(customers)
            .where(
              and(
                eq(customers.workspaceId, id),
                eq(customers.id, values.avatarId),
                eq(customers.archived, false),
              ),
            )
            .for("share");
          if (!customer)
            throw new UserError(
              "That customer profile is unavailable. Choose a different customer.",
            );
        }
        if (key) {
          await tx
            .select({ id: profiles.id })
            .from(profiles)
            .where(eq(profiles.workspaceId, id))
            .for("update");
          const changed = await tx
            .update(offers)
            .set(values ?? { archived: true })
            .where(
              and(
                eq(offers.workspaceId, id),
                eq(offers.id, key),
                eq(offers.archived, false),
              ),
            )
            .returning({ id: offers.id });
          if (!changed.length)
            throw new UserError(
              "This offer is no longer available. Copy your changes before refreshing.",
            );
          if (changed.length) {
            await tx.execute(
              sql`delete from keyword_voice_notes where workspace_id=${id} and offer=${key} and keyword is distinct from ${values?.keyword ?? null}`,
            );
            await tx.execute(
              sql`select set_config('app.review_note','Offer updated. Recheck the price and terms before posting.',true)`,
            );
            await tx
              .update(pieces)
              .set({ review: "draft", scheduledFor: null, zone: null })
              .where(
                and(
                  eq(pieces.workspaceId, id),
                  eq(pieces.archived, false),
                  sql`${pieces.data}->>'offerId'=${key}`,
                ),
              );
          }
        } else if (values)
          await tx.insert(offers).values({ ...values, workspaceId: id });
      });
      revalidatePath("/offers");
      revalidatePath("/automations");
      revalidatePath("/agents");
      return "";
    } catch (error) {
      if (error instanceof UserError) return error.message;
      if (error instanceof z.ZodError) {
        switch (error.issues[0]?.path[0]) {
          case "price":
            return "Use a price with up to seven digits and two decimal places.";
          case "name":
            return "Enter a product or service name.";
          case "details":
            return "Describe what the buyer receives.";
          default:
            return "Check the offer details and selected customer.";
        }
      }
      return withReference(
        "Couldn’t confirm the save. Check Offers in another tab before trying again.",
        reportFailure("offers.save", error),
      );
    }
  });
}
export async function designAction(id: string, data: unknown) {
  return track("action.actions.designAction", async () => {
    const s = await context(id);
    const input = designSchema.parse(data);
    await s.run(async (tx) => {
      await tx
        .update(designs)
        .set({ active: false })
        .where(and(eq(designs.workspaceId, id), eq(designs.active, true)));
      await tx
        .insert(designs)
        .values({ ...input, workspaceId: id, active: true });
    });
    revalidatePath("/settings/design");
  });
}

import { accountKits } from "@/lib/db/kits";
import { currentAccount } from "@/lib/account";
export async function saveKit(
  id: string,
  account: string,
  revision: number,
  kit: unknown,
) {
  return track("action.actions.saveKit", async () => {
    const s = await context(id);
    if (
      !account ||
      (await currentAccount()).active?.id !== account ||
      s.role === "member"
    )
      throw Error("Select an account");
    const next = await accountKits(s.userId, id, account).save(kit, revision);
    if (next) revalidatePath("/settings/design");
    return next;
  });
}
