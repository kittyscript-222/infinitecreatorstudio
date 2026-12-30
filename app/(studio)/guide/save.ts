"use server";

import { requireWorkspace } from "@/lib/auth";
import { integrateGuide } from "@/lib/db/guide";
import { revalidatePath } from "next/cache";

export async function sendBrand(value: unknown) {
  const { workspace, user } = await requireWorkspace();
  const result = await integrateGuide(user.id, workspace.id, value);
  if (!("error" in result)) {
    revalidatePath("/onboarding");
    if (result.customer) revalidatePath("/customers");
  }
  return result;
}
