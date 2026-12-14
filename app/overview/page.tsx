import EmptySection from "./empty-section";
import styles from "./overview.module.css";
import { ideaBank } from "@/lib/db/idea-bank";
import { currentAccount } from "@/lib/account";
import { editorial } from "@/lib/db/editorial";
import { inbox } from "@/lib/db/inbox";
import { campaigns } from "@/lib/db/creator-plans";
import { IntentChip } from "@/app/intent-chip";
import Shell from "../shell";
import Link from "next/link";
import { context } from "@/lib/context";
import { planning } from "@/lib/db/planning";
import { completion, responses } from "@/lib/brand";
import { paths, intents } from "@/lib/ai/model";

export default async function Overview() {
  const s = await context(),
    db = planning(s.userId, s.id);
  const { active, connection } = await currentAccount(),
    account = active?.id;
  const library = editorial(s.userId, s.id);
  const [profile, items, ideas, queue, posts, plans, handoffs] =
    await Promise.all([
      s.profile(),
      db.backlog(account),
      ideaBank(s.userId, s.id, account).count(),
      library.search({ state: "review" }, account),
      db.stats(account),
      campaigns(s.userId, s.id, account).list(),
      s.role === "member" || active?.manual
        ? []
        : inbox(s.userId, s.id, connection).list("Handoff", "", 0, 5),
    ]);
  const recent = posts.filter(
    (p) => p.published.valueOf() >= Date.now() - 7 * 86400000,
  );
  const unscheduled = items.filter(
    (i) => i.review === "approved" && !i.scheduledFor,
  );
  const done = completion(responses(profile)),
    planned = items
      .filter((a) => a.scheduledFor && a.scheduledFor > new Date())
      .sort((a, b) => Number(a.scheduledFor) - Number(b.scheduledFor));
  return (
    <Shell>
      <div className="eyebrow blue">
        {new Intl.DateTimeFormat("en-US", {
          dateStyle: "full",
          timeZone: "UTC",
        }).format(new Date())}
      </div>
      <h1>{active ? "@" + active.handle : "Your studio"}</h1>
      <div className="row">
        <p>
          {plans.length
            ? "Continue " + plans[0].name + " or start a new week."
            : "Plan your week, review drafts and choose what goes live."}
        </p>
        <div className="actions-inline">
          <Link className="button" href="/week">
            Create my week →
          </Link>
          <Link className="button secondary" href="/planner">
            Open planner
          </Link>
          <Link className="button secondary" href="/trends">
            Research trends
          </Link>
        </div>
      </div>
      <section className="panel fields my-6">
        <div className="eyebrow blue">Today’s priorities</div>
        {queue.total > 0 && (
          <Link className="row" href="/review">
            <strong>{queue.total} awaiting review</strong>
            <span className="blue">Review →</span>
          </Link>
        )}
        {unscheduled.length > 0 && (
          <Link className="row" href={"/planner?piece=" + unscheduled[0].id}>
            <strong>{unscheduled.length} approved without a date</strong>
            <span className="blue">Schedule →</span>
          </Link>
        )}
        {handoffs.length > 0 && (
          <Link className="row" href="/agents?stage=Handoff">
            <strong>Conversations need a person</strong>
            <span className="blue">Open inbox →</span>
          </Link>
        )}
        {!items.length && (
          <Link href="/week#start" className="row">
            <strong>Build your first week in three questions</strong>
            <span className="blue">Get started →</span>
          </Link>
        )}
        {!!items.length &&
          !queue.total &&
          !unscheduled.length &&
          !handoffs.length && (
            <Link className="row" href={"/content/" + items[0].id}>
              <strong>Continue · {items[0].title}</strong>
              <span className="blue">Open →</span>
            </Link>
          )}
        {recent.length > 0 && (
          <Link className="blue" href="/performance">
            Last 7 days · {recent.length} posts ·{" "}
            {recent.reduce((n, p) => n + p.saves, 0)} saves ·{" "}
            {recent.reduce((n, p) => n + p.shares, 0)} shares →
          </Link>
        )}
      </section>
      <hr />
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {(
          [
            ["Planned", planned.length, "/planner", "upcoming posts"],
            ["Ideas in the bank", ideas, "/ideas", "ready to develop"],
            [
              "Brand profile",
              done + "%",
              "/onboarding",
              done === 100 ? "Review answers →" : "Train your voice →",
            ],
          ] as const
        ).map(([title, n, url, detail]) => (
          <Link href={url} key={title} className="panel metric">
            <div className="eyebrow">{title}</div>
            <strong>{n}</strong>
            <p>{detail}</p>
          </Link>
        ))}
        <section className="panel metric">
          <div className="eyebrow">Content mix</div>
          {intents.map((k) => {
            const n = items.filter((a) => a.intent === k).length;
            return (
              <div key={k} className="mix">
                {k}
                <progress max={items.length || 1} value={n} />
                {n}
              </div>
            );
          })}
        </section>
      </div>
      <div className={!items.length ? styles.pair : undefined}>
        {(
          [
            ["Next up", planned, "/planner", "Open planner"],
            ["Recent drafts", items, "/carousels", "New carousel"],
          ] as const
        ).map(([label, list, url, action]) =>
          !list.length ? (
            <EmptySection key={label} calendar={label === "Next up"} />
          ) : (
            <section key={label}>
              <div className="rule">
                {label}
                <Link href={url} className="ml-auto blue text-sm">
                  {action} →
                </Link>
              </div>
              {list.slice(0, 5).map((o) => (
                <Link
                  key={o.id}
                  href={
                    o.review === "review" || o.review === "approved"
                      ? "/content/" + o.id
                      : paths[o.kind] + "/" + o.id
                  }
                  className="row border-b py-5"
                >
                  <div>
                    <strong>{o.title}</strong>
                    <p className="hint">
                      {o.platform} · {o.kind}{" "}
                      {o.scheduledFor &&
                        " · " +
                          o.scheduledFor
                            .toISOString()
                            .slice(0, 16)
                            .replace("T", " ") +
                          " UTC"}
                    </p>
                  </div>
                  <IntentChip intent={o.intent} />
                </Link>
              ))}
            </section>
          ),
        )}
      </div>
      <Link className="blue inline-block mt-8" href="/team">
        Manage team →
      </Link>
    </Shell>
  );
}
