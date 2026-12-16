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
  const prior = leaders(posts, +now - 30 * 86400000 - 1);
  return (
    <Report
      key={profile.id}
      handle={profile.handle}
      date={now.toISOString().slice(0, 10)}
      summary={totals(rows)}
      previous={{ average: totals(prior).average, count: prior.length }}
      rows={rows.map(({ title, platform, published, reach, interactions }) => ({
        title,
        platform,
        day: published.toISOString().slice(0, 10),
        reach,
        interactions,
      }))}
    />
  );
}
