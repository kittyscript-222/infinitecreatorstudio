"use server";
import { designSchema } from "@/lib/design";
import { context } from "@/lib/context";
import { money } from "@/lib/brand";
import { customers, offers, designs, profiles, pieces } from "@/lib/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
export async function saveBrand(id: string, input: unknown) {
  const s = await context(id);
  return s.save(input);
}
export async function offerAction(id: string, form: FormData) {
  const s = await context(id);
  if (s.role === "member") throw Error("Owner or admin required");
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
        throw Error("Customer profile unavailable. Reload offers.");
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
        .where(and(eq(offers.workspaceId, id), eq(offers.id, key)))
        .returning({ id: offers.id });
      if (changed.length) {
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
}
export async function designAction(id: string, data: unknown) {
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
}

import { accountKits } from "@/lib/db/kits";
import { currentAccount } from "@/lib/account";
export async function saveKit(
  id: string,
  account: string,
  revision: number,
  kit: unknown,
) {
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
}
