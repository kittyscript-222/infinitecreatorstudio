"use server";
import { createHash } from "node:crypto";
import { reconcileForecasts } from "@/lib/forecast-log";
import { reachHistory } from "@/lib/post-forecast";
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
  track: z.enum(["save", "remove"]).optional(),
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
    const cohort = reachHistory(history, now, !!hours);
    const range = cohort.range;
    let tracking;
    if (s.role !== "member" && range) {
      const store = intelligence(s.userId, workspace, account).forecastLog;
      const state = await store.read();
      let log = state.value ?? [];
      const window = hours
        ? String(hours)
        : predictions.Engagement.week
          ? "early"
          : "late";
      const hash = (text: string) =>
        createHash("sha256")
          .update(
            workspace +
              "|" +
              (account ?? "") +
              "|" +
              text
                .normalize("NFKC")
                .toLowerCase()
                .replace(/[^\p{L}\p{N}]+/gu, " ")
                .trim(),
          )
          .digest("hex");
      const matches = (p: (typeof log)[number]) =>
        p.network === d.platform && p.format === format && p.window === window;
      const exists = log.some((p) => p.piece === piece && matches(p));
      const actual = cohort.rows.map((p) => ({
        published: p.published,
        reach: p.reach,
        opening: hash(p.title),
        rates: {
          Engagement: p.rate,
          Saves: (1000 * p.saves) / p.reach,
          Shares: (1000 * p.shares) / p.reach,
          Comments: (1000 * p.comments) / p.reach,
        },
      }));

      const current = {
        piece,
        network: d.platform,
        format,
        window,
        opening: hash(lines[0]),
        at: now.toISOString(),
        reach: range.central,
        rates: {
          Engagement: predictions.Engagement.report!.candidates[0].value,
          Shares: predictions.Shares.report!.candidates[0].value,
          Saves: predictions.Saves.report!.candidates[0].value,
          Comments: predictions.Comments.report!.candidates[0].value,
        },
      };
      if (parsed.data.track) {
        if (parsed.data.track === "save" && lines[0] !== d.lines[0])
          return {
            error: "Save the opening before tracking its forecast.",
          } as const;
        if (parsed.data.track === "save" && exists)
          return {
            error:
              "This draft already has a forecast for this window. Refresh to see it.",
          } as const;
        log =
          parsed.data.track === "remove"
            ? log.filter((p) => p.piece !== piece || !matches(p))
            : [current, ...log].slice(0, 75);
        if (!(await store.save(log, state.revision)))
          return {
            error: "Forecast history changed. Refresh and try again.",
          } as const;
      }
      const scoped = log.filter(matches);
      const recorded = scoped.find((p) => p.piece === piece);
      tracking = {
        ...reconcileForecasts(scoped, actual),
        saved: !!recorded,
        changed: !!recorded && current.opening !== recorded.opening,
        original: recorded?.rates,
      };
    }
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
          qualified:
            known.filter((p) => p.qualified !== undefined).length >= 3
              ? (1000 * known.reduce((s, p) => s + (p.qualified ?? 0), 0)) /
                known
                  .filter((p) => p.qualified !== undefined)
                  .reduce((s, p) => s + p.reach, 0)
              : undefined,
          count: known.length,
          leads: known.reduce((n, p) => n + p.leads, 0),
          bookings: known.reduce((n, p) => n + p.bookings, 0),
          reach: known.reduce((n, p) => n + p.reach, 0),
        };
    }
    return {
      data: {
        range,
        tracking,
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
