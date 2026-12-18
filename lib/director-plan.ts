import { businessSignal, similarTopic, topicSignal } from "./topic-signals";
import { createHash } from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
import { local } from "./calendar";
import { formatEvidence, type Objective } from "./director";
import { affinity } from "./editorial-lab";
import type { Post } from "./week";
import type { PostIdea } from "./post-ideas";
import type { Decision } from "./intelligence";

type Intent = PostIdea["intent"];
export type Activity = {
  id: string;
  title: string;
  kind: "carousel" | "reel";
  intent: string;
  review: string;
  scheduled: Date | null;
  topic: string | null;
  key: string | null;
  day: string | null;
};
type Day = {
  date: string;
  label: string;
  status: "Suggested" | "Kept" | "Draft" | "Planned" | "Posted" | "Open";
  title?: string;
  intent?: Intent;
  href?: string;
  pick?: {
    idea: PostIdea;
    key: string;
    reason: string;
    format: Activity["kind"];
    evidence: string;
    topicNote?: string;
    experiment?: string;
  };
};
const intent = (s: string) =>
  s === "Grow" || s === "Brand" || s === "Sell" ? s : undefined;
export function ideaKey(i: PostIdea) {
  return createHash("sha256")
    .update(
      JSON.stringify([i.platform, i.title.trim().toLowerCase(), i.offerId]),
    )
    .digest("hex");
}
export function directorPlan(input: {
  ideas: PostIdea[];
  activity: Activity[];
  posts: (Post & { intent: string })[];
  decisions: Decision[];
  outcomes?: import("./intelligence").Outcomes;
  paid?: Set<string>;
  now: Date;
  zone: string;
  goal: Objective;
  canSell: boolean;
}) {
  const { ideas, activity, posts, decisions, now, zone, goal, canSell } = input;
  const dateOf = (d: Date) => local(d, zone).slice(0, 10);
  const today = Temporal.PlainDate.from(dateOf(now));
  const days: Day[] = Array.from({ length: 7 }, (_, n) => {
    const date = today.add({ days: n }).toString();
    const label = new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(new Date(date));
    return { date, label, status: "Open" };
  });
  const recent = posts.filter(
    (p) => +p.published <= +now && +p.published >= +now - 30 * 86400000,
  );
  const measured = posts.filter(
    (p) =>
      p.reach >= 100 &&
      +p.published <= +now - 86400000 &&
      +p.published >= +now - 90 * 86400000,
  );
  const mix = { Grow: 0, Brand: 0, Sell: 0 };
  for (const p of recent) {
    const k = intent(p.intent);
    if (k) mix[k]++;
  }
  const total = mix.Grow + mix.Brand + mix.Sell;
  const target = canSell
    ? { Grow: 3, Brand: 2, Sell: 2 }
    : { Grow: 4, Brand: 3, Sell: 0 };
  const planned = { Grow: 0, Brand: 0, Sell: 0 };
  const used = new Set<string>();
  const activeSkips = decisions.filter(
    (d) =>
      d.action === "skip" && d.date > today.subtract({ days: 30 }).toString(),
  );
  const skipped = new Set(activeSkips.map((d) => d.key));
  const calendar = activity
    .filter((a) => a.scheduled)
    .map((a) => ({ ...a, date: dateOf(a.scheduled!) }));
  const todayPosts = recent.filter((p) => dateOf(p.published) === days[0].date);
  for (const day of days) {
    const posted = day === days[0] ? todayPosts : [];
    const scheduled = calendar.filter((c) => c.date === day.date);
    const drafts = activity.filter(
      (a) => !a.scheduled && a.day === day.date && a.key,
    );
    const p = posted[0] ?? scheduled[0] ?? drafts[0];
    if (!p) continue;
    day.title = p.title;
    day.intent = intent(p.intent);
    day.status = posted.length
      ? "Posted"
      : scheduled.length
        ? "Planned"
        : "Draft";
    if (day.status === "Draft")
      day.href =
        (drafts[0].kind === "reel" ? "/reels/" : "/carousels/") + drafts[0].id;
    for (const a of [...scheduled, ...drafts]) {
      const k = intent(a.intent);
      if (k) planned[k]++;
    }
  }
  for (const a of activity) if (a.key) used.add(a.key);
  const reviews = activity
    .filter((a) => a.review === "approved" || a.review === "changes")
    .slice(0, 50);
  const winners = ideas.filter((idea) => idea.origin === "Follow-up");
  const candidates = ideas
    .filter((i) => i.intent !== "Sell" || canSell)
    .map((idea) => {
      const key = ideaKey(idea);
      const related = reviews.filter((a) => {
        const match = affinity(idea.title, a.topic?.split("\n")[0] || a.title);
        return match.common.length >= 2 && match.score >= 0.3;
      });
      const signal = related.reduce(
        (n, r) => n + (r.review === "approved" ? 1 : -1),
        0,
      );
      const match =
        idea.origin !== "Follow-up" &&
        idea.origin !== "Studio pick" &&
        winners.find(
          (p) =>
            p.platform === idea.platform &&
            affinity(idea.title, p.title).common.length >= 2,
        );
      const base =
        idea.origin === "Follow-up"
          ? 6
          : idea.origin === "Idea Bank" || idea.origin === "Inbox questions"
            ? 5
            : idea.origin === "Trend Radar"
              ? 4
              : idea.origin === "Studio pick"
                ? 0
                : 3;
      const repeated = recent.some(
        (p) => p.title.trim().toLowerCase() === idea.title.toLowerCase(),
      );
      const history = topicSignal(posts, idea, goal, now);
      const business = businessSignal(
        measured,
        idea,
        now,
        input.outcomes ?? {},
        input.paid ?? new Set(),
      );
      const rank =
        Math.min(2, idea.reasoning?.hits.length ?? 0) +
        business.weight +
        history.weight -
        (idea.origin === "Follow-up" ? 0 : Math.min(6, history.recent * 2)) +
        base +
        (match ? 2 : 0) +
        Math.min(2, Math.max(-2, signal)) -
        (repeated && idea.origin !== "Follow-up" ? 6 : 0);
      return { idea, key, rank, signal, match, history, business };
    });
  // Reserve kept suggestions first, so an earlier gap cannot consume a later choice.
  const pins = new Map<string, (typeof candidates)[number]>();
  for (const day of days) {
    if (day.status !== "Open") continue;
    const pin = decisions.find(
      (d) => d.date === day.date && d.action === "keep",
    );
    const item =
      pin && candidates.find((c) => c.key === pin.key && !used.has(c.key));
    if (item) {
      pins.set(day.date, item);
      used.add(item.key);
      planned[item.idea.intent]++;
    }
  }
  const topics = [
    ...days.flatMap((d) => (d.title ? [d.title] : [])),
    ...[...pins.values()].map((c) => c.idea.title),
  ];
  const formats = new Map<string, ReturnType<typeof formatEvidence>>();
  for (const day of days) {
    if (day.status !== "Open") continue;
    const pin = pins.get(day.date);
    // Cap history at one week's weight so a one-sided month can't take over the entire plan.
    const count = planned.Grow + planned.Brand + planned.Sell;
    const gap = (k: Intent) =>
      (target[k] * (1 + count + Math.min(total, 7))) / 7 -
      planned[k] -
      mix[k] * Math.min(1, 7 / Math.max(1, total));
    const ranked = candidates.map((c) => ({
      c,
      score:
        gap(c.idea.intent) * 4 +
        c.rank -
        (topics.some((title) => similarTopic(title, c.idea.title)) ? 10 : 0),
    }));
    const choice =
      pin ??
      ranked
        .filter(({ c }) => !used.has(c.key) && !skipped.has(c.key))
        .sort((a, b) => b.score - a.score)[0]?.c;
    if (!choice) continue;
    const { key, idea, signal, match } = choice;
    const k = idea.intent;
    const evidence =
      formats.get(idea.platform) ??
      formatEvidence(measured, idea.platform, goal, now);
    formats.set(idea.platform, evidence);
    const { preferred, reels, carousels } = evidence;
    const format =
      preferred ??
      (idea.mode === "Story" ||
      idea.starterId === "window" ||
      idea.starterId === "voice"
        ? "reel"
        : "carousel");
    const purpose = {
      Grow: "Make it useful to someone discovering you for the first time.",
      Brand: "Show how you think so people can recognize your approach.",
      Sell: "Help a buyer decide whether your offer fits their needs.",
    }[k];
    const why = pin
      ? "You kept this idea for this day."
      : total && mix[k] === 0
        ? "Your last " +
          total +
          " tagged " +
          (total === 1 ? "post left" : "posts left") +
          " a gap for " +
          k +
          "."
        : "This week’s target is " +
          target[k] +
          " " +
          k +
          " posts out of seven.";
    const history = choice.history;
    const prior = history.evidence;
    const reminder = history.recent
      ? "You covered a similar topic " +
        history.recent +
        (history.recent === 1 ? " time" : " times") +
        " in the last 14 days. Try a new example or address a follow-up question."
      : "";
    const track = prior
      ? "On " +
        idea.platform +
        ", median " +
        goal.toLowerCase() +
        " per reach was " +
        prior.typical.toFixed(2) +
        "% for " +
        prior.n +
        " related " +
        prior.format.toLowerCase() +
        " posts and " +
        prior.baseline.toFixed(2) +
        "% for " +
        prior.m +
        " others in the same format over 90 days."
      : "";
    day.pick = {
      topicNote:
        [reminder, choice.business.reason, track].filter(Boolean).join(" ") ||
        undefined,
      experiment: prior
        ? "Keep the " +
          prior.format.toLowerCase() +
          " format and change only the opening. Compare " +
          goal.toLowerCase() +
          " per reach after a week with the " +
          prior.typical.toFixed(2) +
          "% topic baseline."
        : undefined,
      idea,
      key,
      format,
      reason:
        why +
        " " +
        purpose +
        (match
          ? " It shares a topic with your post “" +
            match.title.slice(0, 100) +
            "”."
          : "") +
        (signal > 0 ? " A related topic earned your team’s approval." : ""),
      evidence: preferred
        ? "Median " +
          goal.toLowerCase() +
          " per reach on " +
          idea.platform +
          " over 90 days was " +
          reels.median.toFixed(2) +
          "% for " +
          reels.count +
          " reels and " +
          carousels.median.toFixed(2) +
          "% for " +
          carousels.count +
          " carousels."
        : format === "reel"
          ? idea.mode === "Story"
            ? "Try telling this story on camera in your own words."
            : "Show the change in two short clips so viewers can compare them."
          : "Try one step per slide so readers can save the sequence.",
    };
    day.status = pin ? "Kept" : "Suggested";
    day.intent = k;
    day.title = idea.title;
    used.add(key);
    if (!pin) {
      planned[k]++;
      topics.push(idea.title);
    }
  }
  return { days, mix, total, zone, target, lastSkip: activeSkips[0] };
}
export type DirectorPlan = ReturnType<typeof directorPlan>;
