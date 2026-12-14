"use server";
import { context } from "@/lib/context";
import { currentAccount } from "@/lib/account";
import { syncInsights } from "@/lib/db/health";
import { revalidatePath } from "next/cache";
export async function refreshInsights(
  workspace: string,
  connection: string,
  auto: boolean,
) {
  const s = await context(workspace),
    { active, rows } = await currentAccount();
  if (
    s.role === "member" ||
    active?.manual ||
    (active?.id ?? "") !== connection
  )
    return "Account changed. Reload to continue.";
  const accounts = rows.filter(
    (r) =>
      (!active || active.id === r.id) &&
      +r.expires > Date.now() &&
      (!auto || !r.insightsAt || +r.insightsAt < Date.now() - 3600000),
  );
  let count = 0,
    skipped = 0,
    failed = 0,
    wait = 0;
  for (const row of accounts) {
    try {
      const result = await syncInsights(s.userId, s.id, row.account);
      if (result === "wait") {
        wait++;
        continue;
      }
      if (!result.startsWith("synced&")) {
        failed++;
        continue;
      }
      const data = new URLSearchParams(result);
      count += Number(data.get("count"));
      skipped += Number(data.get("skipped"));
    } catch {
      failed++;
    }
  }
  if (accounts.length > failed + wait) revalidatePath("/performance");
  return [
    accounts.length > failed + wait ? `${count} posts refreshed.` : "",
    skipped ? `${skipped} skipped due to missing metrics or zero reach.` : "",
    wait ? "Allow five minutes between refreshes." : "",
    failed
      ? "Couldn’t refresh every account. Check Instagram Insights permissions and reconnect in Settings."
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}
