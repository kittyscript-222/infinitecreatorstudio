"use server";
import { track } from "@/lib/trace";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { context } from "@/lib/context";
import { currentAccount } from "@/lib/account";
import { ideaBank } from "@/lib/db/idea-bank";
export async function saveRadar(
  workspace: string,
  account: string | undefined,
  key: string,
  index: number,
) {
  return track("action.ideas.save.saveRadar", async () => {
    const c = await context(z.uuid().parse(workspace));
    if ((await currentAccount()).active?.id !== account) return false;
    await ideaBank(c.userId, c.id, account).save(
      z.string().max(64).parse(key),
      z.number().int().min(0).max(2).parse(index),
    );
    for (const path of ["/ideas", "/overview", "/content", "/trends"])
      revalidatePath(path);
    return true;
  });
}
