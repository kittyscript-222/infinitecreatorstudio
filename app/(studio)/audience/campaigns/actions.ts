"use server";
import { z } from "zod";
import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { currentAccount } from "@/lib/account";
import { kitFor } from "@/lib/kit";
import { context } from "@/lib/context";
import { content } from "@/lib/db/content";
import { configured } from "@/lib/ai/provider";
import { writeLetter } from "@/lib/ai/newsletter";
import { campaigns } from "@/lib/commerce/campaigns";
import { draft } from "@/lib/commerce/letters";
import { reserve } from "@/lib/db/limits";
export async function saveLetter(
  workspace: string,
  account: string | undefined,
  data: unknown,
  key?: string,
  edit?: { id: string; revision: number },
) {
  return track("action.audience.write", async () => {
    const c = await context(workspace);
    if (c.role === "member" || (await currentAccount()).active?.id !== account)
      return { error: "Workspace or account changed. Reload before saving." };
    const api = campaigns(c.userId, c.id);
    const parsed = draft.safeParse(data);
    if (!parsed.success)
      return {
        error:
          "Check the subject, body and link. A split test needs two different subjects and a store button.",
      };
    if (key === undefined) {
      const id = await api.save(parsed.data, edit);
      return id
        ? { id }
        : {
            error:
              "The draft changed or was scheduled. Save as a copy to keep these edits.",
          };
    }
    if (
      !configured() ||
      !z.uuid().safeParse(key).success ||
      !(await reserve("director", workspace))
    )
      return {
        error:
          "Writing unavailable or rate limited. Try later or save manually.",
      };
    const db = content(c.userId, c.id);
    const [profile, { kit }] = await Promise.all([
      c.profile(),
      kitFor(workspace, account),
    ]);
    const job = await db.reserve(key, "newsletter", true);
    if (job.result) return { id: job.result };
    if (!job.ready)
      return { error: job.error || "Check your credits and try again." };
    try {
      const copy = await writeLetter({
        notes: parsed.data.subject + "\n" + parsed.data.body,
        voice: kit?.voice || profile.voiceSummary || "",
        reader: kit?.reader || profile.audienceName || "",
      });
      const id = await api.save(
        { ...parsed.data, ...copy, alternate: "" },
        undefined,
        key,
      );
      if (!id) throw Error("Draft unavailable");
      return { id };
    } catch (error) {
      reportFailure("audience.writer", error);
      await db.finish(key);
      return {
        error:
          "Couldn’t confirm the new draft. Check recent campaigns before trying again. Failed requests are refunded.",
      };
    }
  });
}
