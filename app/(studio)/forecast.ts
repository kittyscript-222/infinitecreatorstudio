"use server";
import { z } from "zod";
import { track } from "@/lib/trace";
import { context } from "@/lib/context";
import { currentAccount } from "@/lib/account";
import { planning } from "@/lib/db/planning";
import { content } from "@/lib/db/content";
import { customerProfiles } from "@/lib/db/customers";
import { intelligence } from "@/lib/db/intelligence";
import { workspaceLimits } from "@/lib/db/tier";
import { fromBrand } from "@/lib/customers";
import {
  atMilestone,
  readerFit,
  compareGoals,
  copyChecks,
  comparableCount,
} from "@/lib/post-forecast";
import { openingIssue } from "@/lib/creative-transfer";
import { draftSchema } from "@/lib/ai/model";

const request = z.object({
  workspace: z.uuid(),
  piece: z.uuid(),
  account: z.string().max(64).optional(),
  hours: z.literal([24, 72, 168, 720]).optional(),
  candidate: z.string().trim().max(240),
  ...draftSchema.pick({ lines: true, caption: true, avatarId: true }).shape,
});
export async function evaluateDraft(input: unknown) {
  return track("action.forecast.evaluateDraft", async () => {
    const parsed = request.safeParse(input);
    if (!parsed.success)
      return {
        error: "Fill in all beats or slides and the caption before comparing.",
      } as const;
    const { workspace, piece, account, candidate, lines, caption, avatarId } =
      parsed.data;
    const s = await context(workspace);
    const { active } = await currentAccount();
    const row = await content(s.userId, workspace).item(piece);
    if (
      !row ||
      row.data.brandId !== account ||
      account !== active?.id ||
      !["carousel", "reel"].includes(row.kind)
    )
      return {
        error: "Open this draft under its original account to compare results.",
      } as const;
    const d = row.data;
    let format = d.story
      ? "Story"
      : d.kind === "carousel"
        ? "Carousel"
        : "Reel";
    const [recent, person, profile] = await Promise.all([
      planning(s.userId, workspace).forecastHistory(
        account,
        d.platform,
        format,
      ),
      avatarId
        ? customerProfiles(s.userId, workspace).get(avatarId)
        : undefined,
      s.profile(),
    ]);
    const now = new Date();
    const hours = parsed.data.hours;
    let history = atMilestone(recent, hours, now);
    if (
      format === "Reel" &&
      d.platform !== "Instagram" &&
      comparableCount(history, now, !!hours) < 8
    ) {
      const videos = atMilestone(
        await planning(s.userId, workspace).forecastHistory(
          account,
          d.platform,
          "Video",
        ),
        hours,
        now,
      );
      if (
        comparableCount(videos, now, !!hours) >
        comparableCount(history, now, !!hours)
      ) {
        history = videos;
        format = "Video";
      }
    }
    const alternatives = [candidate, ...d.variants].filter(
      (v) => !openingIssue(v),
    );
    const openings = [
      ...new Set(
        [lines[0], ...alternatives].map((v) => v.trim()).filter(Boolean),
      ),
    ];
    const predictions = compareGoals(history, openings, now, !!hours);
    const fit = readerFit(
      openings,
      person?.answers ?? fromBrand(profile),
      history.map((h) => h.title),
    );
    const guidance = copyChecks(
      { lines, caption, intent: d.intent },
      person?.answers ?? fromBrand(profile),
    );
    let outcomes;
    if (
      s.role !== "member" &&
      !hours &&
      history.length &&
      (await workspaceLimits(s.userId, s.id)).automatic
    ) {
      const { value } = await intelligence(
        s.userId,
        workspace,
        account,
      ).outcomesFor(history.map((p) => p.id));
      const known = history.flatMap((p) =>
        value[p.id] && p.reach >= 100
          ? [{ ...value[p.id], reach: p.reach }]
          : [],
      );
      if (known.length >= 3)
        outcomes = {
          count: known.length,
          leads: known.reduce((n, p) => n + p.leads, 0),
          bookings: known.reduce((n, p) => n + p.bookings, 0),
          reach: known.reduce((n, p) => n + p.reach, 0),
        };
    }
    return {
      data: {
        predictions,
        format,
        owner: active ? "@" + active.handle : "Workspace posts",
        guidance,
        fit,
        outcomes,
        reader: person?.name ?? "Workspace audience",
      },
    } as const;
  });
}
