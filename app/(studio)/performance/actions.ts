"use server";
import { track } from "@/lib/trace";

import { reportFailure } from "@/lib/failures";
import { editRequest } from "@/lib/measurements";
import { planning } from "@/lib/db/planning";
import { batchSchema, eligibleAccount, recordKey } from "@/lib/post-import";
import { context } from "@/lib/context";
import { currentAccount } from "@/lib/account";
import { syncInsights } from "@/lib/db/health";
import { revalidatePath } from "next/cache";
export async function refreshInsights(
  workspace: string,
  connection: string,
  auto: boolean,
) {
  return track("action.performance.actions.refreshInsights", async () => {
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
      } catch (failure) {
        reportFailure("analytics.sync", failure);
        failed++;
      }
    }
    if (accounts.length > wait) revalidatePath("/performance");
    return [
      accounts.length > failed + wait ? `${count} posts refreshed.` : "",
      skipped ? `${skipped} skipped due to missing metrics or zero reach.` : "",
      wait ? "Allow five minutes between refreshes." : "",
      failed
        ? "Couldn’t refresh every account. Check the status beside each connection."
        : "",
    ]
      .filter(Boolean)
      .join(" ");
  });
}

export async function importResults(
  workspace: string,
  account: string,
  input: unknown,
) {
  return track("action.performance.actions.importResults", async () => {
    const s = await context(workspace),
      { active } = await currentAccount();
    if ((active?.id ?? "") !== account)
      return { error: "Account changed. Reload and preview this file again." };
    const parsed = batchSchema.safeParse(input);
    if (
      !parsed.success ||
      parsed.data.some((row) => !eligibleAccount(row, active?.handle)) ||
      new Set(parsed.data.map(recordKey)).size !== parsed.data.length
    )
      return {
        error:
          "Check the account, numbers, dates and duplicate rows before importing.",
      };
    await planning(s.userId, s.id).importPosts(parsed.data, active?.id);
    revalidatePath("/performance");
    return { count: parsed.data.length };
  });
}

export async function saveMetrics(
  workspace: string,
  account: string,
  input: unknown,
) {
  return track("action.performance.actions.saveMetrics", async () => {
    const s = await context(workspace),
      { active } = await currentAccount();
    if ((active?.id ?? "") !== account)
      return "Account changed. Reload before editing.";
    const request = editRequest.safeParse(input);
    if (!request.success)
      return "Enter positive reach and whole numbers for every interaction.";
    const saved = await planning(s.userId, s.id).measure(
      request.data,
      active?.id,
    );
    if (!saved)
      return "The post changed or is no longer available. Reload for recent results.";
    revalidatePath("/performance");
    revalidatePath("/overview");
    return "";
  });
}
