"use server";
import { parseGoals } from "@/lib/posting-goals";
import { choices } from "@/lib/creator-taste";
import { dnaSchema } from "@/lib/creative-dna";
import { quality } from "@/lib/db/quality";
import { writingRules } from "@/lib/writing-rules";
import { openingKeys } from "@/lib/voice-patterns";
import { sourceNote, copyMutes } from "@/lib/creative-memory";
import { z } from "zod";
import { context } from "@/lib/context";
import { currentAccount } from "@/lib/account";
import { intelligence } from "@/lib/db/intelligence";
import {
  decision,
  brain,
  costForm,
  observation,
  outcomes,
} from "@/lib/intelligence";
import { planning } from "@/lib/db/planning";
import { workspaceLimits } from "@/lib/db/tier";
import { safePostLink } from "@/lib/trend-signals";
import { reportFailure } from "@/lib/failures";
import { track } from "@/lib/trace";
import { revalidatePath } from "next/cache";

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
      if (input.section === "postingGoals") {
        saved = await db.postingGoals.save(parseGoals(form), revision);
      } else if (input.section === "taste") {
        const current = await db.taste.read();
        const row = current.value?.find((r) => r.piece === input.piece);
        if (!row || current.revision !== revision) return conflict;
        const updated = current.value!.filter((r) => r.piece !== input.piece);
        if (!input.remove) {
          const choice = z.enum(choices).parse(input.choice);
          if (choice === "Remember this edit" && row.choice !== choice)
            return invalid;
          updated.unshift({
            ...row,
            choice,
            removed: choice === "Remember this edit" ? row.removed : undefined,
            at: new Date().toISOString(),
          });
        }
        saved = await db.taste.save(updated, revision);
      } else if (input.section === "dna") {
        const raw = input.dna;
        if (typeof raw !== "string" || raw.length > 42000) return invalid;
        let candidate: unknown;
        try {
          candidate = JSON.parse(raw);
        } catch {
          return invalid;
        }
        const next = dnaSchema.parse(candidate);
        if (Buffer.byteLength(JSON.stringify({ value: next })) > 42000)
          return "Memory is full. Shorten an example or forget one before saving.";
        saved = await db.dna.save(next, revision);
      } else if (input.section === "quality") {
        const rules = writingRules.parse({
          hook: Number(input.hook),
          banned: [
            ...new Set(
              String(input.banned ?? "")
                .split(/\r?\n/)
                .map((s) => s.trim())
                .filter(Boolean),
            ),
          ],
          noEmoji: input.noEmoji === "on",
          noTags: input.noTags === "on",
          salesAction: input.salesAction === "on",
          noTestimonials: input.noTestimonials === "on",
        });
        saved = await quality(s.userId, s.id, active).save(rules, revision);
        if (saved) {
          revalidatePath("/reels", "layout");
          revalidatePath("/carousels", "layout");
        }
      } else if (input.section === "files") {
        const current = await db.files.read();
        if (current.revision !== revision) return conflict;
        const rows = current.value ?? [];
        const key = input.source ? z.uuid().parse(input.source) : null;
        if (key && !rows.some((r) => r.id === key)) return conflict;
        if (!key && rows.length >= 12)
          return "Remove a source to make room for another.";
        const next = rows.filter((r) => r.id !== key);
        if (!input.remove) {
          const note = sourceNote.parse({
            ...input,
            id: key ?? crypto.randomUUID(),
            enabled: input.enabled === "on",
          });
          next.unshift(note);
        }
        if (Buffer.byteLength(JSON.stringify(next)) > 41000)
          return "The library is full. Shorten an excerpt or remove an older source.";
        saved = await db.files.save(next, revision);
      } else if (input.section === "brain") {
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
            guideDesign: old.value?.guideDesign,
            researchLinks:
              input.research === "" ? [] : old.value?.researchLinks,
            research: String(input.research ?? old.value?.research ?? ""),
            styleNotes: current,
            useAI: input.useAI === "on",
            adaptCopy: input.adaptCopy === "on",
            since:
              input.restart === "on"
                ? new Date().toISOString()
                : old.value?.since,
            muted: copyMutes(form.getAll("mute").map(String)),
            ignoredOpenings: openingKeys
              .filter((t) => form.getAll("ignoreOpening").includes(t.key))
              .map((t) => t.key),
            autoOpenings: input.autoOpenings === "on",
          }),
          revision,
        );
      } else if (input.section === "decisions") {
        const current = await db.decisions.read();
        if (current.revision !== revision) return conflict;
        const entry = decision.parse(input);
        const next = (current.value ?? []).filter(
          (d) =>
            d.key !== entry.key &&
            !(
              entry.action === "keep" &&
              d.action === "keep" &&
              d.date === entry.date
            ),
        );
        if (!input.remove) next.unshift(entry);
        saved = await db.decisions.save(next.slice(0, 100), revision);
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
            const item = observation.parse({
              ...input,
              views: Number(input.views),
              baseline: Number(input.baseline),
            });
            const link = safePostLink(item.url);
            if (!link) return "Use a public Instagram or TikTok link.";
            if (items.length >= 10 && !items.some((row) => row.url === link))
              return "Remove a source before adding another.";
            const host = new URL(link).hostname;
            const domain = item.network.toLowerCase() + ".com";
            if (host !== domain && !host.endsWith("." + domain))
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
              visits: input.visits ? Number(input.visits) : undefined,
              qualified: input.qualified ? Number(input.qualified) : undefined,
              subscribers: input.subscribers
                ? Number(input.subscribers)
                : undefined,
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
      if (input.section === "postingGoals") {
        revalidatePath("/settings/posting-goals");
        revalidatePath("/onboarding");
      }
      revalidatePath("/guide");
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

export async function qualityReport(workspace: string, account: string) {
  return track("action.director.quality", async () => {
    const s = await context(z.uuid().parse(workspace));
    const active = (await currentAccount()).active?.id;
    if (s.role === "member" || (active ?? "") !== account) return null;
    return quality(s.userId, s.id, active).report();
  });
}
