"use server";
import { context } from "@/lib/context";
import { money } from "@/lib/brand";
import { offers, designs } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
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
    if (key)
      await tx
        .update(offers)
        .set(values ?? { archived: true })
        .where(and(eq(offers.workspaceId, id), eq(offers.id, key)));
    else if (values)
      await tx.insert(offers).values({ ...values, workspaceId: id });
  });
  revalidatePath("/offers");
}
export async function designAction(id: string, data: unknown) {
  const s = await context(id);
  const input = z
    .object({
      name: z.string().trim().min(1).max(80),
      systemText: z.string().trim().min(1).max(6000),
      palette: z.array(z.string().regex(/^#[0-9a-f]{6}$/i)).length(3),
      fonts: z.enum(["Sans", "Serif", "Mono"]),
    })
    .parse(data);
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
