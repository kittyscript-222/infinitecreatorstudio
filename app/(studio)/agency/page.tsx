import Capacity from "./capacity";
import { clientWork } from "@/lib/operations-review";
import { agencyMargins } from "@/lib/db/intelligence";
import { margin } from "@/lib/intelligence";
import Brief from "./brief";
import { campaigns } from "@/lib/db/creator-plans";
import { agencyCampaign } from "@/lib/agency-campaign";
import { reportFailure } from "@/lib/failures";
import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import Shell from "@/app/shell";
import { currentAccount, remember } from "@/lib/account";
import { context } from "@/lib/context";
import { track } from "@/lib/trace";
import { workspacePage } from "@/lib/site-metadata";
import { billing } from "@/lib/commerce/plans";
import {
  deliveryAlert,
  compareDelivery,
  hasElite,
  productionTask,
  destinations,
} from "@/lib/agency";
import { productionLoad } from "@/lib/db/agency";
import styles from "./desk.module.css";
export const metadata = workspacePage("Agency desk");
export default async function Agency({
  searchParams,
}: {
  searchParams: Promise<{ target?: string; focus?: string; changed?: string }>;
}) {
  const { userId, id, role } = await context();
  if (role === "member") redirect("/overview");
  const params = await searchParams;
  const target = Number(params.target);
  const goal =
    Number.isInteger(target) && target >= 1 && target <= 14 ? target : 3;
  const { active, options } = await currentAccount();
  const elite = hasElite(await billing(userId, id));
  const roster = elite ? options : active ? [active] : options.slice(0, 1);
  const now = new Date();
  const counts = await productionLoad(
    userId,
    id,
    roster.map((a) => a.id),
    now,
  );
  const month = new Date().toISOString().slice(0, 7);
  const accounts = elite
    ? await agencyMargins(
        userId,
        id,
        roster.map((a) => a.id),
        month,
      )
    : new Map<string, import("@/lib/intelligence").Costs>();
  const profit = [...accounts.values()].reduce(
    (n, c) => n + margin(c).profit,
    0,
  );
  const usd = (amount: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(amount / 100);
  const byId = new Map(counts.map((c) => [c.profile, c]));
  const clients = roster
    .map((account) => {
      const load = byId.get(account.id) ?? {
        deadline: null,
        drafts: 0,
        changes: 0,
        review: 0,
        ready: 0,
        scheduled: 0,
        pending: 0,
      };
      return {
        account,
        budget: accounts.get(account.id),
        alert: deliveryAlert(load, !account.manual && !!account.expired, now),
        ...load,
        ...productionTask(load, goal),
      };
    })
    .sort(
      (a, b) =>
        compareDelivery(a, b) ||
        b.gap - a.gap ||
        a.account.handle.localeCompare(b.account.handle),
    );
  const filters = {
    all: "All clients",
    urgent: "Urgent",
    risk: "Needs approval",
    gap: "Below target",
    covered: "On target",
  };
  const focus =
    params.focus === "urgent" ||
    params.focus === "risk" ||
    params.focus === "gap" ||
    params.focus === "covered"
      ? params.focus
      : "all";
  const visible = clients.filter(
    (c) =>
      focus === "all" ||
      (focus === "urgent"
        ? c.alert?.urgent
        : focus === "risk"
          ? c.pending > 0
          : focus === "gap"
            ? c.gap > 0
            : c.gap === 0),
  );
  const campaignId = crypto.randomUUID();
  async function create(_: string, form: FormData) {
    "use server";
    return track("action.agency.create", async () => {
      const s = await context(id);
      if (
        s.userId !== userId ||
        s.role === "member" ||
        !hasElite(await billing(s.userId, id))
      )
        return "Elite access changed. Reload Agency desk.";
      const profile = (await currentAccount()).options.find(
        (a) => a.id === form.get("profile"),
      );
      if (!profile) return "Select an available client profile.";
      const campaign = agencyCampaign(Object.fromEntries(form));
      if (!campaign) return "Complete each field and choose a valid date.";
      try {
        const saved = await campaigns(s.userId, id, profile.id).save({
          id: campaignId,
          ...campaign,
        });
        if (!saved)
          return "Check your saved campaigns for this brief or the 50 campaign limit. Reload before trying again.";
      } catch (error) {
        reportFailure("plan.cloud", error);
        return "Couldn’t confirm the save. Check the client’s saved campaigns before retrying.";
      }
      await remember(userId, id, profile.id);
      revalidatePath("/", "layout");
      redirect("/week?campaign=" + campaignId);
    });
  }
  async function open(form: FormData) {
    "use server";
    return track("action.agency.open", async () => {
      const s = await context(id);
      const key = String(form.get("go"));
      const profile = (await currentAccount()).options.find(
        (a) => a.id === form.get("profile"),
      );
      if (
        s.role === "member" ||
        s.userId !== userId ||
        !profile ||
        (key !== "deadline" && !Object.hasOwn(destinations, key))
      )
        redirect("/agency?changed=1");
      if (key === "deadline") {
        const [load] = await productionLoad(
          userId,
          id,
          [profile.id],
          new Date(),
        );
        if (!load?.deadline || load.deadline.id !== form.get("piece"))
          redirect("/agency?changed=1");
        await remember(userId, id, profile.id);
        revalidatePath("/", "layout");
        redirect("/content/" + load.deadline.id);
      }
      await remember(userId, id, profile.id);
      revalidatePath("/", "layout");
      redirect(destinations[key as keyof typeof destinations]);
    });
  }
  return (
    <Shell active="/agency">
      <div className={styles.desk}>
        <div>
          <div className="eyebrow blue">
            {elite ? "Elite Agency" : "Single profile preview"}
          </div>
          <h1>Agency desk</h1>
          {accounts.size > 0 && (
            <p>
              <strong>{usd(profit)} estimated profit</strong> · {accounts.size}{" "}
              of {roster.length} clients with costs entered for {month}
            </p>
          )}
          <p>
            Plan the next seven days. Only approved reels and carousels with a
            date count toward each client’s target.
          </p>
        </div>
        {!elite && (
          <div className={styles.banner}>
            <div>
              <strong>Manage every profile together</strong>
              <p>
                Elite Agency includes the full client roster and separate 30-day
                calendar exports.
              </p>
            </div>
            <Link href="/billing#elite">See pricing →</Link>
          </div>
        )}
        {params.changed && (
          <p role="alert">
            The profile or its next deadline changed. Check the updated queue
            and select it again.
          </p>
        )}
        {!clients.length ? (
          <section className="panel">
            <h2>Add your first client</h2>
            <p>
              Connect an Instagram account or add a manual profile. Manual
              profiles are saved in this browser.
            </p>
            <Link className="blue" href="/settings/instagram">
              Add a profile →
            </Link>
          </section>
        ) : (
          <>
            {elite && (
              <div className="panel fields">
                <div className="eyebrow">Weekly briefing · All clients</div>
                <h2>
                  {
                    clients.filter(
                      (c) => c.gap > 0 || c.review || c.changes || c.pending,
                    ).length
                  }{" "}
                  profiles need attention
                </h2>
                <Capacity
                  clients={clients.map(
                    ({
                      account,
                      gap,
                      ready,
                      drafts,
                      changes,
                      review,
                      pending,
                      scheduled,
                    }) => ({
                      handle: account.handle,
                      gap,
                      ready,
                      drafts,
                      changes,
                      review,
                      pending,
                      scheduled,
                    }),
                  )}
                />
                <p>
                  {clients.reduce((sum, c) => sum + c.changes, 0)} revisions ·{" "}
                  {clients.reduce(
                    (sum, c) => sum + Math.max(0, c.gap - c.ready),
                    0,
                  )}{" "}
                  slots without approved work ·{" "}
                  {
                    clients.filter(
                      (c) => c.budget && margin(c.budget).profit < 0,
                    ).length
                  }{" "}
                  negative client margins this month
                </p>
                {clients
                  .filter((c) => c.pending || c.gap || c.review || c.changes)
                  .slice(0, 3)
                  .map((c) => (
                    <p key={c.account.id}>
                      <strong>@{c.account.handle}</strong> ·{" "}
                      {c.pending
                        ? "Review dated posts awaiting approval"
                        : c.label}{" "}
                      · {c.gap} open slots{" "}
                      {c.budget?.lead && " · " + c.budget.lead}
                    </p>
                  ))}
                <small>
                  Based on the selected weekly target. Costs entered for{" "}
                  {clients.filter((c) => c.budget).length} of {clients.length}{" "}
                  profiles.
                </small>
              </div>
            )}
            <div className={styles.stats}>
              {[
                ["Profiles", clients.length],
                ["Awaiting review", clients.reduce((a, c) => a + c.review, 0)],
                [
                  "Approved & planned",
                  clients.reduce((a, c) => a + c.scheduled, 0),
                ],
                ["Open slots", clients.reduce((a, c) => a + c.gap, 0)],
              ].map(([label, n]) => (
                <div key={label}>
                  {label}
                  <strong>{n}</strong>
                </div>
              ))}
            </div>
            {elite && (
              <details className="panel">
                <summary>Workload by account lead</summary>
                <p className="hint">
                  All client profiles, grouped by the lead entered in this
                  month’s costs. Approval and revision counts can overlap.
                </p>
                {clientWork(clients).map(([name, c]) => (
                  <div className="rule" key={name}>
                    <strong>{name}</strong>
                    <p className="hint">
                      {c.clients} profiles · {c.pending} pending approvals ·{" "}
                      {c.changes} revisions · {c.slots} open slots
                    </p>
                  </div>
                ))}
              </details>
            )}
            {elite && (
              <Brief
                profiles={roster.map(({ id, handle }) => ({ id, handle }))}
                create={create}
              />
            )}
            <form className={styles.controls}>
              <label>
                Posts per client
                <input
                  type="number"
                  min="1"
                  max="14"
                  required
                  name="target"
                  defaultValue={goal}
                />
              </label>
              <label>
                Show
                <select name="focus" defaultValue={focus}>
                  {Object.entries(filters).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <button>Update view</button>
            </form>
            <div>
              <h2>Production queue</h2>
              <Link
                className="blue"
                href={"/agency?target=" + goal + "&focus=urgent"}
              >
                {clients.filter((c) => c.alert?.urgent).length} urgent ·
                deadlines within 48 hours, revisions or expired access →
              </Link>
              <p>
                The next approval deadline comes first. Choose an action to
                switch profiles. A planned post still needs to be published.
              </p>
            </div>
            {!visible.length && (
              <Link className="blue" href={"/agency?target=" + goal}>
                No matches. Show all clients →
              </Link>
            )}
            {visible.map((c) => (
              <form action={open} key={c.account.id} className={styles.client}>
                <input type="hidden" name="profile" value={c.account.id} />
                <div>
                  <h3>@{c.account.handle}</h3>
                  {c.alert && (
                    <p>
                      <strong>{c.alert.label}</strong>
                    </p>
                  )}
                  {c.budget && (
                    <small>
                      {c.budget.lead || "Unassigned"} ·{" "}
                      {usd(margin(c.budget).profit)} profit
                    </small>
                  )}
                  <small>
                    {c.account.manual
                      ? "Manual · this browser"
                      : c.account.expired
                        ? "Instagram access expired"
                        : "Connected"}
                  </small>
                </div>
                <div>
                  <strong>
                    {c.scheduled} / {goal} planned
                  </strong>
                  <progress
                    aria-label={"Approved posts for " + c.account.handle}
                    max={goal}
                    value={Math.min(goal, c.scheduled)}
                  />
                  {c.pending > 0 && (
                    <small>{c.pending} dated without approval</small>
                  )}
                </div>
                <div className={styles.actions}>
                  {c.deadline ? (
                    <>
                      <input type="hidden" name="piece" value={c.deadline.id} />
                      <button name="go" value="deadline">
                        {c.deadline.stage === "changes"
                          ? "Revise"
                          : c.deadline.stage === "draft"
                            ? "Finish"
                            : "Review"}{" "}
                        next post →
                      </button>
                    </>
                  ) : (
                    <button name="go" value={c.go}>
                      {c.label} →
                    </button>
                  )}
                </div>
                {c.deadline && (
                  <div
                    className={styles.deadline}
                    data-soon={
                      Date.parse(c.deadline.at) - now.getTime() < 86400000
                    }
                  >
                    <time dateTime={c.deadline.at}>
                      {new Date(c.deadline.at)
                        .toISOString()
                        .slice(0, 16)
                        .replace("T", " ")}{" "}
                      UTC
                    </time>
                    <span>{c.deadline.title}</span>
                    <strong>
                      {c.deadline.stage === "changes"
                        ? "Changes requested"
                        : c.deadline.stage === "review"
                          ? "Awaiting approval"
                          : "Draft"}
                    </strong>
                  </div>
                )}
                <div className={styles.links}>
                  {elite && (
                    <button className="bare" name="go" value="margin">
                      Client margin
                    </button>
                  )}
                  {(
                    [
                      [
                        "drafts",
                        c.drafts === 1 ? "1 draft" : c.drafts + " drafts",
                      ],
                      ["revisions", c.changes + " to revise"],
                      ["review", c.review + " in review"],
                      ["schedule", c.ready + " ready to plan"],
                      ["calendar", "Calendar"],
                      ["week", "Create"],
                      ["analytics", "Performance"],
                    ] as const
                  ).map(([key, label]) => (
                    <button key={key} className="bare" name="go" value={key}>
                      {label}
                    </button>
                  ))}
                  {elite && (
                    <Link
                      href={
                        "/agency/report?" +
                        new URLSearchParams({
                          workspace: id,
                          profile: c.account.id,
                        })
                      }
                    >
                      Client report →
                    </Link>
                  )}
                  {elite && (
                    <a
                      href={
                        "/agency/calendar?" +
                        new URLSearchParams({
                          workspace: id,
                          profile: c.account.id,
                        })
                      }
                      download
                    >
                      Approved calendar · CSV ↓
                    </a>
                  )}
                </div>
              </form>
            ))}
          </>
        )}
        <p className="hint">
          Profiles organize work within a shared team. Use separate workspaces
          for clients who need private access. Untagged content stays in{" "}
          <Link href="/content" className="blue">
            My content
          </Link>{" "}
          under All accounts.
        </p>
      </div>
    </Shell>
  );
}
