"use server";
import { pattern, reviewOpening } from "@/lib/editorial-lab";
import { kinds, platform } from "@/lib/ai/model";
import { formatPatterns } from "@/lib/voice-patterns";
import { comparisons } from "@/lib/creative-review";
import { z } from "zod";
import { context } from "@/lib/context";
import { currentAccount } from "@/lib/account";
import {
  dailyPlan,
  comparePeriods,
  reviewCopy,
  type Brief,
} from "@/lib/briefing";
import { productionLoad } from "@/lib/db/agency";
import { productionTask } from "@/lib/agency";
import { planning } from "@/lib/db/planning";
import { editorial } from "@/lib/db/editorial";
import { inbox } from "@/lib/db/inbox";
import { intelligence } from "@/lib/db/intelligence";
import { customerProfiles } from "@/lib/db/customers";
import { workspaceLimits } from "@/lib/db/tier";
import { reserve } from "@/lib/db/limits";
import { store } from "@/lib/commerce/store";
import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { ideaBank } from "@/lib/db/idea-bank";
import { evidence } from "@/lib/intelligence";

const schema = z.object({
  workspace: z.uuid(),
  account: z.string().max(64).optional(),
  minutes: z.union([z.literal(10), z.literal(30), z.literal(60)]),
  question: z.string().trim().min(2).max(240),
});
export async function askStudio(input: unknown): Promise<Brief | string> {
  return track("action.studio.ask", async () => {
    try {
      const data = schema.safeParse(input);
      if (!data.success) return "Choose a prompt or ask a short question.";
      const { workspace, account, minutes, question } = data.data;
      const s = await context(workspace),
        { active, connection, options } = await currentAccount();
      if (active?.id !== account) return "Account changed. Reload to continue.";
      if (!(await reserve("studioAsk", s.userId)))
        return "Please wait a moment before asking again.";
      const manager = s.role !== "member",
        db = planning(s.userId, s.id),
        now = new Date();
      const lookup = question.match(
        /(?:find|search|show)(?: me)?(?: my)?(?: saved| unused)? ideas?(?: about| on| for| matching)?\s+(.+)/i,
      );
      if (lookup) {
        const q = lookup[1]
          .trim()
          .replace(/[?.!]$/, "")
          .slice(0, 120);
        const found = await ideaBank(s.userId, s.id, account).feed(
          undefined,
          1,
          { q, related: "1" },
        );
        const href = "/ideas?" + new URLSearchParams({ q, related: "1" });
        return {
          title: "Matching ideas · " + found.total,
          note: "Related words across saved ideas. Check the source for previous adaptations.",
          steps: found.rows.length
            ? found.rows.slice(0, 5).map((r) => ({
                title: r.data.lines[0],
                detail: r.data.platform + " · " + r.data.intent,
                topic: r.data.topic,
                href: "/content/" + r.id,
                minutes: 5,
              }))
            : [{ title: "Try another search", detail: q, href, minutes: 2 }],
        };
      }
      const notes = intelligence(s.userId, s.id, account);
      if (
        /recording campaign|repurpose.*(?:recording|podcast|long video)|(?:video|recording|podcast).*campaign/i.test(
          question,
        )
      ) {
        return {
          title: "One recording, several formats",
          note: "Start in Reel Studio. The assistant cannot read your local footage. Nothing publishes automatically.",
          steps: [
            {
              title: "Choose the source",
              detail:
                "Open a long video, add captions and review distinct picks.",
              href: "/reels",
              minutes: 10,
            },
            {
              title: "Build the brief",
              detail:
                "Open Repurpose Studio, choose a reader and goal and review the campaign drafts.",
              href: "/reels",
              minutes: 15,
            },
            {
              title: "Check the calendar",
              detail:
                "Review open dates and confirm each adaptation in Planner.",
              href: "/planner",
              minutes: 5,
            },
          ],
        };
      }
      if (
        /hook experiment|opening pattern|which hooks?|what hooks?|test.*opening/i.test(
          question,
        )
      ) {
        const goal = manager
          ? ((await notes.brain.read()).value?.goal ?? "Engagement")
          : "Engagement";
        const posts = await db.stats(account);
        const tests = comparisons(posts, goal, now).filter(
          (t) => Math.abs(t.a - t.b) >= 0.01,
        );
        return {
          title: "Opening experiments",
          note:
            "Median " +
            goal.toLowerCase() +
            " per reach, by platform and format. Uses posts 1–90 days old with at least 100 reach. These are associations. Keep topic and format fixed in your next test.",
          steps: tests.length
            ? tests.slice(0, 5).map((t) => {
                const example = posts.find((p) => p.id === t.id)!;
                return {
                  title: t.label + " · Test " + t.name,
                  detail:
                    "With " +
                    t.name +
                    " in the title · " +
                    t.a.toFixed(2) +
                    "% (" +
                    t.withCount +
                    " posts). Without · " +
                    t.b.toFixed(2) +
                    "% (" +
                    t.withoutCount +
                    " posts).",
                  topic:
                    "Write a fresh opening " +
                    (t.a > t.b ? "using " : "without ") +
                    t.name +
                    " for this topic. Use only supported facts. " +
                    example.title,
                  format: t.label.toLowerCase().includes("reel")
                    ? ("reel" as const)
                    : ("carousel" as const),
                  href: "/performance",
                  minutes: 10,
                };
              })
            : [
                {
                  title: "Check your performance sample",
                  detail:
                    "Each comparison needs three posts on both sides and a measurable difference.",
                  href: "/performance",
                  minutes: 5,
                },
              ],
        };
      }
      if (
        /agenc|clients? (?:need|require)|^clients$|approval backlog/i.test(
          question,
        ) &&
        manager
      ) {
        const access = await workspaceLimits(s.userId, s.id);
        if (access.portal) {
          const loads = await productionLoad(
            s.userId,
            s.id,
            options.map((a) => a.id),
            now,
          );
          const steps = options
            .map((a) => {
              const row = loads.find((l) => l.profile === a.id) ?? {
                drafts: 0,
                changes: 0,
                pending: 0,
                ready: 0,
                scheduled: 0,
                review: 0,
              };
              const task = productionTask(row, 3);
              return {
                title:
                  "@" +
                  a.handle +
                  " · " +
                  (row.pending ? "Check dated approvals" : task.label),
                detail:
                  row.changes +
                  " changes requested · " +
                  row.review +
                  " in review · " +
                  task.gap +
                  " open slots",
                href: "/agency",
                minutes: 5,
                priority:
                  row.pending * 10 +
                  row.changes * 3 +
                  row.review * 2 +
                  task.gap,
              };
            })
            .filter((r) => r.priority)
            .sort((a, b) => b.priority - a.priority);
          return {
            title: "Client priorities",
            note: "All profiles · next seven days · three scheduled posts per client. Showing up to five clients with remaining work.",
            steps: steps.length
              ? steps.slice(0, 5)
              : [
                  {
                    title: "Open agency desk",
                    detail: "No outstanding items found for this target.",
                    href: "/agency",
                    minutes: 5,
                  },
                ],
          };
        }
        return {
          title: "Client priorities",
          note: "Client operations require Elite.",
          steps: [
            {
              title: "See Elite",
              detail: "Check client workloads and monthly costs.",
              href: "/billing#elite",
              minutes: 5,
            },
          ],
        };
      }
      if (/objection|reader|customer|audience/i.test(question)) {
        const people = await customerProfiles(s.userId, s.id).list();
        const steps = people
          .flatMap((p) =>
            p.answers.objections.map((o) => ({
              title: p.name + " · " + o.concern,
              detail: o.answer,
              href: "/customers",
              minutes: 5,
              topic:
                "Address this customer question: " +
                o.concern +
                "\nUse this approved answer: " +
                o.answer,
            })),
          )
          .slice(0, 6);
        return {
          title: "Customer objections",
          note: "From active customer profiles in this workspace. These are saved answers, not live conversation counts.",
          steps: steps.length
            ? steps
            : [
                {
                  title: "Add your first objection",
                  detail:
                    "Record one question and an answer in your own words.",
                  href: "/customers",
                  minutes: 5,
                },
              ],
        };
      }
      const posts = await db.stats(account);
      if (
        /sale|revenue|booking|money|convert|order/i.test(question) &&
        manager
      ) {
        if (!(await workspaceLimits(s.userId, s.id)).automatic)
          return "Post attribution requires Pro or Elite.";
        const [results, orders] = await Promise.all([
          notes.outcomesFor(posts.map((p) => p.id)),
          store(s.userId, s.id).orders(),
        ]);
        const steps = posts.flatMap((p) => {
          const manual = results.value[p.id],
            paid = orders.filter(
              (o) => o.origin_post === p.id && !o.revoked_at,
            );
          if (!manual && !paid.length) return [];
          const totals = new Map<string, number>();
          for (const o of paid)
            totals.set(o.currency, (totals.get(o.currency) ?? 0) + o.amount);
          const amounts = Array.from(totals, ([currency, amount]) =>
            new Intl.NumberFormat("en-US", {
              currency,
              style: "currency",
            }).format(amount / 100),
          );
          return [
            {
              title: p.title,
              detail:
                paid.length +
                " paid orders " +
                amounts.join(" · ") +
                (manual
                  ? " · Recorded separately: " +
                    manual.leads +
                    " leads, " +
                    manual.bookings +
                    " bookings, $" +
                    manual.external.toFixed(2) +
                    " outside sales"
                  : ""),
              href: "/director?post=" + p.id + "#results",
              minutes: 5,
              topic: p.title,
            },
          ];
        });
        return {
          title: "Attributed outcomes",
          note: "Matches the latest 50 Studio orders with up to 200 posts. Outside sales and bookings are entered manually.",
          steps: steps.length
            ? steps
            : [
                {
                  title: "Track your first outcome",
                  detail: "Choose a published post and add any outside sales.",
                  href: "/director#results",
                  minutes: 5,
                },
              ],
        };
      }
      if (
        /engagement|month|drop|change|decline|compare|performance/i.test(
          question,
        )
      ) {
        const comparison = comparePeriods(posts, now);
        return {
          title: "Engagement over time",
          note: "Median interactions per reach across two consecutive 14-day periods, excluding the last 24 hours. Includes posts with reach of 100 or more. Changes in audience and format can affect results.",
          steps: comparison.length
            ? comparison.map((c) => ({
                title:
                  c.network +
                  " · " +
                  (c.current > c.previous ? "+" : "") +
                  (c.current - c.previous).toFixed(2) +
                  " percentage points",
                detail:
                  c.current.toFixed(2) +
                  "% across " +
                  c.count +
                  " recent posts vs " +
                  c.previous.toFixed(2) +
                  "% across " +
                  c.before +
                  " earlier posts. Compare similar formats before changing your approach.",
                href: "/performance",
                minutes: 5,
              }))
            : [
                {
                  title: "More history needed",
                  detail:
                    "Each period needs at least three eligible posts on the same platform.",
                  href: "/performance",
                  minutes: 5,
                },
              ],
        };
      }
      const goal =
        (manager ? (await notes.brain.read()).value?.goal : undefined) ??
        "Engagement";
      if (
        /best|winner|winning|strongest|worked|repurpose|follow.up/i.test(
          question,
        )
      ) {
        const source = question
          .match(
            /(?:best|winning|strongest)(?:[ -]performing)? (reel|carousel)/i,
          )?.[1]
          ?.toLowerCase();
        const requested = question
          .match(/(?:into|as|to) (?:a |an )?(carousel|reel|idea)/i)?.[1]
          ?.toLowerCase();
        const format =
          requested === "carousel" ||
          requested === "reel" ||
          requested === "idea"
            ? requested
            : undefined;
        const wins = evidence(
          source
            ? posts.filter((p) => p.format.toLowerCase().includes(source))
            : posts,
          goal,
          now,
        );
        return {
          title: "Follow-up opportunities",
          note:
            "The strongest above-median " +
            goal.toLowerCase() +
            " rate per platform in the last 90 days. Posts need 100 reach and 24 hours of history.",
          steps: wins.length
            ? wins.map((w) => ({
                format,
                title: w.top.title,
                detail:
                  w.network +
                  " · " +
                  w.value.toFixed(2) +
                  "% vs " +
                  w.median.toFixed(2) +
                  "% median across " +
                  w.count +
                  " posts. Plan a follow-up with a new example.",
                topic:
                  "Create an original " +
                  (format ?? "follow-up") +
                  " with a different example about " +
                  w.top.title,
                minutes: 15,
                href: "/week?post=" + w.top.id,
              }))
            : [
                {
                  title: "Test three openings",
                  detail:
                    "We need at least three eligible posts and a clear winner.",
                  href: "/week",
                  minutes: 15,
                },
              ],
        };
      }
      if (
        !/plan|today|minute|next|priorit|inbox|lead|review|do now|schedule|calendar|week|open slots|when.*post/i.test(
          question,
        )
      )
        return "I can check today’s workload, engagement, winning posts, customer objections and recorded sales. Try one of the prompts below.";
      const threads =
        manager && !active?.manual ? inbox(s.userId, s.id, connection) : null;
      const [dashboard, queue, qualified, handoff] = await Promise.all([
        db.dashboard(now, account),
        editorial(s.userId, s.id).search({ state: "review" }, account),
        threads?.list("Qualified", "", 0, 1),
        threads?.list("Handoff", "", 0, 1),
      ]);
      if (/calendar|open slots|when.*post|schedule/i.test(question)) {
        const steps = Array.from({ length: 7 }, (_, i) =>
          new Date(+now + i * 86400000).toISOString().slice(0, 10),
        ).map((date) => {
          const scheduled = dashboard.week.find((w) => w.date === date)?.n ?? 0;
          return {
            title: date + " · " + (scheduled ? scheduled + " planned" : "Open"),
            detail: scheduled
              ? "Review upcoming posts"
              : "Choose a draft for this slot",
            href: "/planner?date=" + date,
            minutes: 5,
          };
        });
        return {
          title: "Next seven days",
          note: "Upcoming posts in UTC. Choose a day to open the planner.",
          steps,
        };
      }
      return dailyPlan({
        posts,
        now,
        minutes,
        goal,
        review: queue.total,
        approved: dashboard.approved,
        planned: dashboard.planned,
        drafts: dashboard.drafts.length,
        qualified: qualified?.length ?? 0,
        handoff: handoff?.length ?? 0,
      });
    } catch (error) {
      reportFailure("studio.ask", error);
      return "Couldn’t read this workspace. Refresh and try again.";
    }
  });
}

export async function checkVoice(input: unknown) {
  return track("action.studio.voice", async () => {
    try {
      const {
        workspace,
        account,
        avatarId,
        lines,
        caption,
        alternatives,
        network,
        kind,
      } = schema
        .pick({ workspace: true, account: true })
        .extend({
          avatarId: z.uuid().nullish(),
          alternatives: z.array(z.string().max(160)).max(3).default([]),
          network: z.enum(platform).optional(),
          kind: z.enum(kinds).optional(),
          lines: z.array(z.string().max(500)).min(1).max(10),
          caption: z.string().max(2500),
        })
        .parse(input);
      const s = await context(workspace);
      if ((await currentAccount()).active?.id !== account)
        return ["Account changed. Reload to continue."];
      if (!(await reserve("studioAsk", s.userId)))
        return ["Wait a moment before checking again."];
      const [notes, person] = await Promise.all([
        s.role === "member"
          ? null
          : intelligence(s.userId, s.id, account).brain.read(),
        avatarId ? customerProfiles(s.userId, s.id).get(avatarId) : undefined,
      ]);
      const brain = notes?.value;
      const feedback = reviewCopy(
        lines,
        caption,
        brain ?? null,
        person?.answers,
      );
      if (!network || (kind !== "reel" && kind !== "carousel")) return feedback;
      const history =
        s.role === "member"
          ? []
          : (await planning(s.userId, s.id).stats(account)).filter(
              (p) =>
                p.platform === network &&
                (account ||
                  (!p.sourceConnection &&
                    (!p.external ||
                      p.external.startsWith("recorded:workspace:")))),
            );
      const signal = pattern(
        history,
        network,
        kind,
        brain?.goal ?? "Engagement",
        new Date(),
      );
      const titles = history.map((p) => p.title);
      const checks = [lines[0], ...alternatives].flatMap((hook, index) => {
        const result = reviewOpening(
          hook,
          titles,
          person?.answers.language || brain?.language || "",
          [brain?.avoid, person?.answers.avoid].filter(Boolean).join("\n"),
          signal,
        );
        return result ? [{ ...result, index, hook }] : [];
      });
      for (const c of checks.sort((a, b) => b.score - a.score)) {
        feedback.push(
          (c.index ? "Alternative" : "Current") +
            " · " +
            c.score +
            "/10 · “" +
            c.hook.slice(0, 90) +
            "” " +
            (c.flags[0] || c.notes[0] || "No opening flags."),
        );
      }
      return feedback;
    } catch (error) {
      reportFailure("studio.ask", error);
      return ["Couldn’t review the draft. Check its length and retry."];
    }
  });
}

export async function campaignContext(input: unknown) {
  return track("action.studio.campaign", async () => {
    try {
      const { workspace, account } = schema
        .pick({ workspace: true, account: true })
        .parse(input);
      const s = await context(workspace);
      if ((await currentAccount()).active?.id !== account)
        return { error: "Account changed. Reload to continue." } as const;
      if (!(await reserve("studioAsk", s.userId)))
        return { error: "Wait a moment before refreshing." } as const;
      const db = intelligence(s.userId, s.id, account);
      const [profile, people, offers, posts, notes] = await Promise.all([
        s.profile(),
        customerProfiles(s.userId, s.id).list(),
        s.offers(),
        planning(s.userId, s.id).stats(account),
        s.role === "member" ? null : db.brain.read(),
      ]);
      const goal = notes?.value?.goal ?? "Engagement";
      const measured = posts.filter(
        (p) =>
          account ||
          (!p.sourceConnection &&
            (!p.external || p.external.startsWith("recorded:workspace:"))),
      );
      const patterns =
        s.role !== "member" && profile.learnEdits
          ? formatPatterns(
              await db.openings(notes?.value?.since),
              notes?.value?.ignoredOpenings,
            ).filter((p) => !p.muted)
          : [];
      return {
        data: {
          goal,
          patterns: patterns.map(({ note, count, total, kind }) => ({
            note: (kind === "reel" ? "Reels" : "Carousels") + " · " + note,
            count,
            total,
          })),
          experiments: comparisons(measured, goal, new Date()),
          leaders: evidence(measured, goal, new Date()).map((w) => ({
            platform: w.top.platform,
            title: w.top.title,
          })),
          people: people.map(({ id, name, answers }) => ({
            id,
            name,
            phrase: answers.language.split("\n")[0],
            objection: answers.objections.at(0),
          })),
          offers: offers.map(({ id, name, avatarId }) => ({
            id,
            name,
            avatarId,
          })),
        },
      } as const;
    } catch (error) {
      reportFailure("studio.ask", error);
      return {
        error:
          "Couldn’t load campaign guidance. Retry or continue with local drafts.",
      } as const;
    }
  });
}
