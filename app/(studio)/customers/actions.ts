"use server";
import { track } from "@/lib/trace";

import { reportFailure } from "@/lib/failures";
import { revalidatePath } from "next/cache";
import { context } from "@/lib/context";
import { customerProfiles } from "@/lib/db/customers";
import { customerInput } from "@/lib/customers";
export async function changeProfile(
  workspace: string,
  input: unknown,
  archive?: boolean,
) {
  return track("action.customers.actions.changeProfile", async () => {
    const s = await context(workspace);
    if (s.role === "member")
      return "Only owners and admins can manage customer profiles.";
    const parsed = customerInput.safeParse(input);
    if (!parsed.success)
      return "Check the required fields and shorten any phrase over 160 characters.";
    const { id, revision } = parsed.data;
    const db = customerProfiles(s.userId, s.id);
    try {
      if (archive !== undefined && id) {
        const result = await db.archive(id, revision, archive);
        if (result === "linked")
          return "Choose another customer on each linked offer before archiving.";
        if (result === "changed")
          return "This profile changed. Reload to review it before saving.";
      } else if (!(await db.save(parsed.data)))
        return "This profile changed. Reload to review it before saving.";
    } catch (e) {
      reportFailure("profile.write", e);
      if ((e as { cause?: { code?: string } }).cause?.code === "23505")
        return "An active profile already has that name. Choose another name.";
      return "Couldn’t save the profile. Check your connection and try again.";
    }
    revalidatePath("/", "layout");
    return "";
  });
}
