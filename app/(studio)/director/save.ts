"use server";
import { z } from "zod";
import { context } from "@/lib/context";
import { currentAccount } from "@/lib/account";
import { intelligence } from "@/lib/db/intelligence";
import { brain, costForm, observation, outcomes } from "@/lib/intelligence";
import { planning } from "@/lib/db/planning";
import { youtubeBreakout } from "@/lib/competitors";
import { workspaceLimits } from "@/lib/db/tier";
import { safePostLink } from "@/lib/trend-signals";
import { reportFailure } from "@/lib/failures";
import { track } from "@/lib/trace";
import { revalidatePath } from "next/cache";
import { reserve } from "@/lib/db/limits";

export async function updateDirector(
  workspace: string,
  account: string,
  form: FormData,
) {
  return track("action.director.update", async () => {
    const s = await context(workspace);
    const active = (await currentAccount()).active?.id;
    if (s.role === "member" || (active ?? "") !== account)
      return "Account changed. Reload to continue.";
    const db = intelligence(s.userId, s.id, active);
    const input = Object.fromEntries(form);
    const revision = Number(input.revision);
    const invalid = "Check your entries and try again.";
    const conflict = "Settings or access changed. Reload before saving again.";
    if (!Number.isSafeInteger(revision) || revision < 0) return invalid;
    try {
      let saved = false;
      if (input.section === "brain") {
        const old = await db.brain.read();
        if (old.revision !== revision) return conflict;
        const current = String(input.styleNotes ?? "").trim();
        const previous =
          input.remember === "on"
            ? Array.from(
                new Set([
                  old.value?.styleNotes ?? "",
                  ...(old.value?.previous ?? []),
                ]),
              )
                .filter((v) => v && v !== current)
                .slice(0, 3)
            : [];
        saved = await db.brain.save(
          brain.parse({
            ...input,
            previous,
            styleNotes: current,
            useAI: input.useAI === "on",
            autoOpenings: input.autoOpenings === "on",
          }),
          revision,
        );
      } else {
        const access = await workspaceLimits(s.userId, s.id);
        if (!access.automatic) return conflict;
        if (input.section === "watch") {
          const current = await db.watch.read();
          if (current.revision !== revision) return conflict;
          const items = current.value ?? [];
          let next = items;
          if (input.remove !== undefined) {
            next = items.filter((row) => row.url !== input.remove);
          } else {
            if (input.handle && !(await reserve("director", s.userId)))
              return "Try another lookup later.";
            const item = input.handle
              ? await youtubeBreakout(String(input.handle).trim())
              : observation.parse({
                  ...input,
                  views: Number(input.views),
                  baseline: Number(input.baseline),
                });
            if (!item)
              return "Check the handle. At least five public uploads and a positive median are needed.";
            const link = safePostLink(item.url);
            if (!link) return "Use a public Instagram, TikTok or YouTube link.";
            if (items.length >= 10 && !items.some((row) => row.url === link))
              return "Remove a source before adding another.";
            const host = new URL(link).hostname;
            if (
              !(item.network === "YouTube"
                ? /(^|\.)(youtube\.com|youtu\.be)$/.test(host)
                : host === item.network.toLowerCase() + ".com" ||
                  host.endsWith("." + item.network.toLowerCase() + ".com"))
            )
              return "Choose the platform that matches this link.";
            next = [
              { ...item, url: link },
              ...items.filter((row) => row.url !== link),
            ];
          }
          saved = await db.watch.save(next, revision);
        } else if (input.section === "outcomes") {
          const post = z.uuid().parse(input.post);
          const rows = await planning(s.userId, s.id).stats(active);
          if (!rows.some((r) => r.id === post)) return conflict;
          const updated = {
            [post]: {
              leads: Number(input.leads),
              bookings: Number(input.bookings),
              external: Number(input.external),
            },
          };
          if (input.remove) delete updated[post];
          saved = await db
            .outcome(post)
            .save(outcomes.parse(updated), revision);
        } else if (input.section === "costs" && access.portal && active) {
          const cost = costForm.parse(input);
          const rows = await db.costs.read();
          if (rows.revision !== revision) return conflict;
          const other = (rows.value ?? []).filter(
            (c) => c.month !== cost.month,
          );
          if (!input.remove && other.length >= 24)
            return "Remove an older month before saving another.";
          saved = await db.costs.save(
            input.remove ? other : [cost, ...other],
            revision,
          );
        }
      }
      if (!saved) return conflict;
      revalidatePath("/director");
      revalidatePath("/overview");
      revalidatePath("/agency");
      return "Saved";
    } catch (e) {
      if (e instanceof z.ZodError) return invalid;
      reportFailure("director.save", e);
      return "Couldn’t confirm the update. Reload to check before retrying.";
    }
  });
}
