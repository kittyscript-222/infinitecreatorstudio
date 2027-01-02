import { sql } from "drizzle-orm";
import { currentAccount } from "@/lib/account";
import type { context } from "@/lib/context";
import { intelligence } from "@/lib/db/intelligence";
import { GoalForm } from "../../director/posting-progress";
import css from "../../director/posting-progress.module.css";
export default async function GoalEditor({
  studio,
  onboarding = false,
}: {
  studio: Awaited<ReturnType<typeof context>>;
  onboarding?: boolean;
}) {
  if (studio.role === "member") return null;
  const { active } = await currentAccount();
  const account = active?.id;
  const scope = active ? "@" + active.handle : "All accounts";
  const [setting, zone] = await Promise.all([
    intelligence(studio.userId, studio.id, account).postingGoals.read(),
    studio.run(
      async (tx) =>
        (
          await tx.execute<{ timezone: string }>(
            sql`select timezone from workspaces where id=${studio.id}`,
          )
        ).rows[0].timezone,
    ),
  ]);
  const goals = setting.value ?? {};
  const summary = [
    goals.daily && goals.daily + " per day",
    goals.weekly && goals.weekly + " per week",
  ]
    .filter(Boolean)
    .join(" · ");
  const form = (
    <GoalForm
      key={JSON.stringify([studio.id, account])}
      workspace={studio.id}
      account={account ?? ""}
      revision={setting.revision}
      goals={goals}
      zone={zone}
      scope={scope}
    />
  );
  return (
    <section className={"panel " + css.box} aria-label="Posting frequency">
      {onboarding ? (
        <details>
          <summary>Posting goals · {summary || "Optional"}</summary>
          <p>
            How often would you like to post? Content Director tracks your
            progress and suggests how many posts to plan.
          </p>
          {form}
        </details>
      ) : (
        <>
          <div className={css.top}>
            <h3>{scope}</h3>
            <span>{summary || "No goals set"}</span>
          </div>
          {form}
        </>
      )}
    </section>
  );
}
