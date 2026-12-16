import { pattern } from "@/lib/editorial-lab";
import { intelligence } from "@/lib/db/intelligence";
import { notFound } from "next/navigation";
import { workspacePage } from "@/lib/site-metadata";
import { workspaceLimits } from "@/lib/db/tier";
import { context } from "@/lib/context";
import { currentAccount } from "@/lib/account";
import { planning } from "@/lib/db/planning";
import { leaders } from "@/lib/trend-signals";
import { totals } from "@/lib/performance-report";
import Report from "./report";
export const metadata = workspacePage("Client report");
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ profile?: string; workspace?: string }>;
}) {
  const params = await searchParams;
  const { userId, id, role } = await context();
  if (
    role === "member" ||
    params.workspace !== id ||
    !(await workspaceLimits(userId, id)).portal
  )
    notFound();
  const profile = (await currentAccount()).options.find(
    (a) => a.id === params.profile,
  );
  if (!profile) notFound();
  const now = new Date();
  const posts = await planning(userId, id).stats(profile.id);
  const rows = leaders(posts, +now);
  const db = intelligence(userId, id, profile.id);
  const [outcomes, brain] = await Promise.all([
    db.outcomesFor(rows.map((p) => p.id)),
    db.brain.read(),
  ]);
  const goal = brain.value?.goal ?? "Engagement";
  const signal = rows.length
    ? pattern(posts, rows[0].platform, rows[0].format, goal, now)
    : undefined;
  const prior = leaders(posts, +now - 30 * 86400000 - 1);
  return (
    <Report
      key={profile.id}
      handle={profile.handle}
      experiment={
        signal
          ? [
              (signal.include ? "Try a " : "Avoid a ") +
                signal.name +
                " on the next " +
                rows[0].platform +
                " " +
                rows[0].format +
                ".",
              "Over the last 90 days the median " +
                goal.toLowerCase() +
                " rate was " +
                signal.high.toFixed(2) +
                "% for " +
                signal.n +
                " posts using this approach versus " +
                signal.low.toFixed(2) +
                "% for " +
                signal.m +
                " others. Keep the topic fixed and compare results at the same age.",
            ].join(" ")
          : undefined
      }
      date={now.toISOString().slice(0, 10)}
      summary={totals(rows)}
      previous={{ average: totals(prior).average, count: prior.length }}
      rows={rows.map(
        ({ id: postId, title, platform, published, reach, interactions }) => ({
          leads: outcomes.value?.[postId]?.leads,
          bookings: outcomes.value?.[postId]?.bookings,
          title,
          platform,
          day: published.toISOString().slice(0, 10),
          reach,
          interactions,
        }),
      )}
    />
  );
}
