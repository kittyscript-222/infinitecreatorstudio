import { commercialSignals } from "@/lib/db/commercial";
import { growthPlan } from "@/lib/growth-plan";
import { intelligence } from "@/lib/db/intelligence";
import { evidence } from "@/lib/intelligence";
import { strategy } from "@/lib/strategy";
import { workspacePage } from "@/lib/site-metadata";
import { suggestToday } from "@/lib/creative-brief";
import { fromBrand } from "@/lib/customers";
import CreationDesk from "./creation-desk";
import { configured } from "@/lib/ai/provider";
import Start from "./start";
import { formatName, workPath } from "@/lib/work-links";
import styles from "./overview.module.css";
import { ideaBank } from "@/lib/db/idea-bank";
import { currentAccount } from "@/lib/account";
import { editorial } from "@/lib/db/editorial";
import { inbox } from "@/lib/db/inbox";
import { campaigns } from "@/lib/db/creator-plans";
import { CreateButton } from "@/app/launch";
import PostGallery from "@/app/post-gallery";
import {
  CalendarDays,
  ListChecks,
  MessagesSquare,
  ClipboardCheck,
  ArrowUpRight,
  Radar,
  Sparkles,
  FilePenLine,
  ArrowRight,
} from "lucide-react";
import { rate } from "@/lib/calendar";
import Shell from "../shell";
import Link from "next/link";
import { context } from "@/lib/context";
import { planning } from "@/lib/db/planning";
import { completion, responses } from "@/lib/brand";
import { intents } from "@/lib/ai/model";

export const metadata = workspacePage("Home");
export default async function Overview() {
  const s = await context(),
    db = planning(s.userId, s.id);
  const { active, connection } = await currentAccount(),
    account = active?.id;
  const library = editorial(s.userId, s.id);
  const now = new Date();
  const [
    profile,
    summary,
    ideas,
    queue,
    posts,
    plans,
    memory,
    qualified,
    handoffs,
    offers,
  ] = await Promise.all([
    s.profile(),
    db.dashboard(now, account),
    ideaBank(s.userId, s.id, account).count(),
    library.search({ state: "review" }, account),
    db.stats(account),
    campaigns(s.userId, s.id, account).list(),
    s.role === "member"
      ? null
      : intelligence(s.userId, s.id, account).brain.read(),
    s.role === "member" || active?.manual
      ? []
      : inbox(s.userId, s.id, connection).list("Qualified", "", 0, 5),
    s.role === "member" || active?.manual
      ? []
      : inbox(s.userId, s.id, connection).list("Handoff", "", 0, 5),
    s.offers(),
  ]);
  const { drafts, week, planned, total, approved, firstApproved, totals } =
    summary;
  const resume = drafts[0];
  const recent = posts.filter(
    (p) => p.published.valueOf() >= Date.now() - 7 * 86400000,
  );
  const done = completion(responses(profile));
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(now.getTime() + i * 86400000),
      date = day.toISOString().slice(0, 10);
    const entry = week.find((w) => w.date === date);
    return {
      date,
      label: day.toLocaleDateString("en-US", {
        weekday: "short",
        timeZone: "UTC",
      }),
      posts: entry?.n ?? 0,
      first: entry?.first,
    };
  });
  const empty = days.slice(1).find((d) => !d.posts);
  const scoped = posts.filter(
    (p) =>
      account ||
      (!p.sourceConnection &&
        (!p.external || p.external.startsWith("recorded:workspace:"))),
  );
  const recommendation = strategy(scoped, now);
  const strongest = recommendation?.winner;
  const goal = memory?.value?.goal ?? "Engagement";
  const signal = evidence(scoped, goal, now)[0];
  const action = growthPlan(
    scoped,
    await commercialSignals(s, account, scoped),
    goal,
    now,
    offers.length === 1 ? offers[0] : undefined,
  );
  const reader =
    memory?.value?.audience || profile.audienceName || profile.audienceSummary;
  const tasks = [
    ...(handoffs.length
      ? [
          {
            icon: MessagesSquare,
            title: "A conversation needs a human reply",
            action: "Open inbox",
            url: "/agents?stage=Handoff&lead=" + handoffs[0].id,
          },
        ]
      : []),
    ...(qualified.length
      ? [
          {
            icon: MessagesSquare,
            title: "Qualified leads to review",
            action: "Review next steps",
            url: "/agents?stage=Qualified&lead=" + qualified[0].id,
          },
        ]
      : []),
    ...(signal && signal.top.id !== action?.source
      ? [
          {
            icon: Sparkles,
            title:
              signal.network +
              " · " +
              goal +
              " " +
              signal.lift.toFixed(1) +
              " points above median",
            action: "Plan a follow-up",
            url: "/week?post=" + signal.top.id,
          },
        ]
      : []),
    ...(queue.total
      ? [
          {
            icon: ListChecks,
            title: queue.total + " awaiting review",
            action: "Review",
            url: "/review",
          },
        ]
      : []),
    ...(approved
      ? [
          {
            icon: ClipboardCheck,
            title: approved + " approved without a date",
            action: approved > 1 ? "Choose a post" : "Plan a post",
            url:
              approved > 1
                ? "/content?state=approved&plan=undated"
                : "/planner?piece=" +
                  firstApproved +
                  (empty ? "&date=" + empty.date : ""),
          },
        ]
      : []),
    ...(drafts.length > 0 && !approved
      ? [
          {
            icon: CalendarDays,
            title: empty
              ? empty.label +
                " " +
                Number(empty.date.slice(-2)) +
                " has no post yet"
              : "Pick a date for a draft",
            action: "Choose a draft",
            url: "/planner" + (empty ? "?date=" + empty.date : ""),
          },
        ]
      : []),
    ...(!total && !plans.length
      ? [
          {
            icon: Sparkles,
            title: "Build your first week",
            action: "Get started",
            url: "/week#start",
          },
        ]
      : []),
    ...(!total
      ? [
          {
            icon: Radar,
            title: ideas
              ? ideas + (ideas === 1 ? " idea" : " ideas") + " ready to use"
              : scoped.length
                ? "Look for a fresh angle"
                : "Find your first idea",
            action: ideas ? "Idea Bank" : "Trend Radar",
            url: ideas ? "/ideas" : "/trends",
          },
        ]
      : []),
  ];
  return (
    <Shell>
      <div className="eyebrow blue">
        {new Intl.DateTimeFormat("en-US", {
          dateStyle: "full",
          timeZone: "UTC",
        }).format(new Date())}
      </div>
      <div className={"row " + styles.heading}>
        <div>
          <h1>{active ? "@" + active.handle : "Your studio"}</h1>
        </div>
        <div className="actions-inline">
          {s.role !== "member" && (
            <Link className="blue" href="/director">
              Content Director →
            </Link>
          )}
          <CreateButton>New post</CreateButton>
        </div>
      </div>
      <CreationDesk
        suggestions={suggestToday(
          profile.pillars?.[0] ?? "",
          fromBrand(profile),
          scoped
            .filter((p) => +p.published >= +now - 30 * 86400000)
            .map((p) => p.title),
          signal?.top.title,
        )}
        key={JSON.stringify([s.userId, s.id, account])}
        scope={JSON.stringify([s.userId, s.id, account ?? null, "voice"])}
        manager={s.role !== "member"}
        ai={configured()}
      />
      <Start
        key={[s.id, s.userId, account].join(":")}
        workspace={s.id}
        user={s.userId}
        account={account}
      />
      {resume && (
        <Link href={workPath(resume)} className={styles.resume}>
          <span className={styles.resumeIcon}>
            <FilePenLine size={21} />
          </span>
          <span>
            <span className="eyebrow">
              {resume.review === "changes"
                ? "Changes requested"
                : "Continue editing"}{" "}
              · {formatName(resume)}
            </span>
            <strong>{resume.title}</strong>
          </span>
          <span className={styles.open}>
            Resume <ArrowRight size={17} />
          </span>
        </Link>
      )}
      <div className={styles.focus}>
        <section>
          <h2>
            {!total &&
            !plans.length &&
            !handoffs.length &&
            !queue.total &&
            !qualified.length &&
            !scoped.length
              ? "Start with an idea"
              : "Today’s priorities"}
          </h2>
          {plans.length > 0 && (
            <Link className={styles.task} href="/week">
              <CalendarDays size={18} />
              <strong>{plans[0].name}</strong>
              <span>Open week →</span>
            </Link>
          )}
          {tasks.map(({ icon: Icon, title, action, url }) => (
            <Link className={styles.task} key={url} href={url}>
              <Icon size={18} />
              <strong>{title}</strong>
              <span>{action} →</span>
            </Link>
          ))}
          {!plans.length && !tasks.length && (
            <Link className={styles.task} href="/trends">
              <Radar size={18} />
              <strong>You’re caught up</strong>
              <span>Explore trends →</span>
            </Link>
          )}
        </section>
        <section className={styles.suggestion}>
          <div className="eyebrow blue">
            {action
              ? "Today’s brief · " + action.seed.format
              : strongest
                ? "Today’s draft · " + recommendation?.format
                : "Suggested next step"}
          </div>
          {action ? (
            <>
              <h2>{action.heading}</h2>
              <p>{action.why}</p>
              {reader && (
                <p>
                  <strong>For </strong>
                  {reader}
                </p>
              )}
              <div className={styles.experiment}>{action.test}</div>
              <CreateButton seed={action.seed}>
                Open prepared brief <ArrowUpRight size={16} />
              </CreateButton>
              {action.source && (
                <Link
                  className="blue"
                  href={"/week?post=" + action.source + "#campaign-topic"}
                >
                  Plan a 30-day campaign →
                </Link>
              )}
            </>
          ) : strongest && recommendation ? (
            <>
              <h2>{strongest.title}</h2>
              <p>
                {rate(strongest).toFixed(1)}% engagement ·{" "}
                {strongest.reach.toLocaleString("en-US")} reached on{" "}
                {strongest.platform}. {recommendation.why}
              </p>
              <p>{recommendation.analysis.next}</p>
              <details>
                <summary>Why this post?</summary>
                <p className="hint">
                  {recommendation.qualified
                    ? "Among recent posts aged 1–90 days with at least 100 reached, this had the highest adjusted engagement."
                    : "Early suggestion based on available posts."}{" "}
                  Each rate includes 100 extra impressions at the sample average
                  to reduce the influence of small audiences. Based on up to 200
                  recent results.
                </p>
              </details>
              <p className="hint">Review the brief before generating.</p>
              <CreateButton
                className="secondary"
                seed={{
                  title: strongest.title,
                  format: recommendation.format,
                  platform: strongest.platform,
                  intent: strongest.intent,
                  followUp: {
                    id: strongest.id,
                    focus: recommendation.analysis.focus,
                  },
                }}
              >
                Draft this follow-up <ArrowUpRight size={16} />
              </CreateButton>
              <Link
                className="blue"
                href={"/week?post=" + strongest.id + "#campaign-topic"}
              >
                Plan a 30-day campaign →
              </Link>
            </>
          ) : done < 100 ? (
            <>
              <h2>Give your drafts a voice.</h2>
              <p>
                Tell the studio who you write for and share a few posts that
                sound like you.
              </p>
              <Link href="/onboarding" className="blue">
                Train your voice · {done}% complete →
              </Link>
            </>
          ) : (
            <>
              <h2>Find a new angle.</h2>
              <p>
                Compare formats in Trend Radar and save a hook for your next
                post.
              </p>
              <Link href="/trends" className="blue">
                Explore trends →
              </Link>
            </>
          )}
        </section>
      </div>
      <section className={styles.calendar}>
        <div className="row">
          <h2>
            Next seven days <small>UTC</small>
          </h2>
          <Link className="blue" href="/planner">
            Open calendar →
          </Link>
        </div>
        <div className={styles.days}>
          {days.map(({ date, label, posts, first }, i) => (
            <Link
              key={date}
              aria-current={!i ? "date" : undefined}
              aria-label={label + " " + date + ", " + posts + " upcoming posts"}
              href={"/planner?date=" + date + (posts ? "&piece=" + first : "")}
            >
              <span>{label}</span>
              <strong>{Number(date.slice(-2))}</strong>
              <small>
                {posts ? posts + " post" + (posts > 1 ? "s" : "") : "+"}
              </small>
            </Link>
          ))}
        </div>
      </section>
      {!!drafts.length && (
        <section>
          <div className="row">
            <h2>Recent drafts</h2>
            <Link href="/content" className="blue">
              My content →
            </Link>
          </div>
          <PostGallery items={drafts.slice(0, 3)} />
        </section>
      )}

      <div className="row my-6">
        <h2>At a glance</h2>
        <Link className="blue" href="/performance?days=7">
          Last 7 days · {recent.length} posts ·{" "}
          {recent.reduce((n, p) => n + p.saves, 0)} saves →
        </Link>
      </div>
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {(
          [
            ["Planned", planned, "/planner", "upcoming posts"],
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
            const n = totals.find((a) => a.intent === k)?.n ?? 0;
            return (
              <div key={k} className="mix">
                {k}
                <progress max={total || 1} value={n} />
                {n}
              </div>
            );
          })}
        </section>
      </div>
      <Link className="blue inline-block mt-8" href="/team">
        Manage team →
      </Link>
    </Shell>
  );
}
