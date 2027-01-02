import Link from "next/link";
import { Target, CheckCircle2 } from "lucide-react";
import {
  encouragement,
  type PostingGoals,
  type postingProgress,
} from "@/lib/posting-goals";
import { Edit } from "./form";
import css from "./posting-progress.module.css";
export default function PostingProgress({
  workspace,
  account,
  scope,
  zone,
  goals,
  revision,
  progress,
}: {
  workspace: string;
  account: string;
  scope: string;
  zone: string;
  goals: PostingGoals;
  revision: number;
  progress: ReturnType<typeof postingProgress>;
}) {
  const active = !!(goals.daily || goals.weekly);
  return (
    <section className={css.box} aria-label="Posting goals">
      <div className={css.top}>
        <h3>
          <Target size={19} aria-hidden />
          Posting goals
        </h3>
        <span>
          {scope} · {zone}
        </span>
      </div>
      {active ? (
        <div className={css.grid}>
          {(["daily", "weekly"] as const).map((key) => {
            const target = goals[key];
            if (!target) return null;
            const period = key === "daily" ? "today" : "this week";
            const stats = progress[key];
            const done = Math.min(target, stats.published);
            const next = Math.min(target - done, stats.scheduled);
            return (
              <div key={key}>
                <div className={css.top}>
                  <strong>
                    {key === "daily" ? "Today" : "This week · Mon–Sun"}
                  </strong>
                  <b>
                    {done === target && (
                      <CheckCircle2 size={16} aria-label="Goal reached" />
                    )}
                    {stats.published} / {target} published
                  </b>
                </div>
                <div className={css.track} aria-hidden>
                  <i style={{ width: (done / target) * 100 + "%" }} />
                  <i style={{ width: (next / target) * 100 + "%" }} />
                </div>
                <span>
                  {stats.scheduled} scheduled {period}
                </span>
                <p>{encouragement(target, stats, period)}</p>
              </div>
            );
          })}
        </div>
      ) : (
        <p>
          Choose how often you want to post. See what’s live and how many more
          posts to plan.
        </p>
      )}
      <details>
        <summary>{active ? "Edit goals" : "Set posting goals"}</summary>
        <GoalForm {...{ workspace, account, scope, zone, goals, revision }} />
      </details>
      {active && (
        <footer>
          <span>
            Published counts come from recorded or synced posts. Upcoming
            calendar slots count as planned until their scheduled time.
          </span>
          <Link href="/planner">View calendar →</Link>
        </footer>
      )}
    </section>
  );
}

export function GoalForm({
  workspace,
  account,
  scope,
  zone,
  goals,
  revision,
}: Omit<Parameters<typeof PostingProgress>[0], "progress">) {
  return (
    <Edit
      section="postingGoals"
      workspace={workspace}
      account={account}
      revision={revision}
      label="Save posting goals"
    >
      <div className={css.grid}>
        <label>
          Posts per day
          <input
            name="daily"
            type="number"
            min={1}
            max={999}
            step={1}
            placeholder="e.g. 1"
            defaultValue={goals.daily}
          />
        </label>
        <label>
          Posts per week
          <input
            name="weekly"
            type="number"
            min={1}
            max={999}
            step={1}
            placeholder="e.g. 5"
            defaultValue={goals.weekly}
          />
        </label>
      </div>
      <span>
        Set one or both goals for {scope}. Clear a field and save to turn that
        goal off. Days start at midnight in {zone}. Weeks start on Monday.
      </span>
    </Edit>
  );
}
