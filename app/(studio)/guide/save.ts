"use server";

import { currentAccount } from "@/lib/account";
import { requireWorkspace } from "@/lib/auth";
import { integrateGuide } from "@/lib/db/guide";
import { revalidatePath } from "next/cache";

export async function sendBrand(value: unknown) {
  const { workspace, user } = await requireWorkspace();
  const result = await integrateGuide(
    user.id,
    workspace.id,
    value,
    (await currentAccount()).active?.id ?? null,
  );
  if (!("error" in result)) {
    revalidatePath("/onboarding");
    if (result.brainRevision) revalidatePath("/director");
    if (result.customer) revalidatePath("/customers");
  }
  return result;
}
