import { workspacePage } from "@/lib/site-metadata";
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
  const drafts = items.filter(
    (i) => !i.scheduledFor && (i.review === "draft" || i.review === "changes"),
  );
  const resume = drafts[0];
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
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.now() + i * 86400000),
      date = day.toISOString().slice(0, 10);
    return {
      date,
      label: day.toLocaleDateString("en-US", {
        weekday: "short",
        timeZone: "UTC",
      }),
      posts: planned.filter((p) =>
        p.scheduledFor?.toISOString().startsWith(date),
      ),
    };
  });
  const empty = days.slice(1).find((d) => !d.posts.length);
  const strongest = posts
    .filter((r) => r.reach > 0)
    .sort((a, b) => rate(b) - rate(a))[0];
  const tasks = [
    ...(handoffs.length
      ? [
          {
            icon: MessagesSquare,
            title: "Conversations need a reply",
            action: "Open inbox",
            url: "/agents?stage=Handoff",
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
    ...(unscheduled.length
      ? [
          {
            icon: ClipboardCheck,
            title: unscheduled.length + " approved without a date",
            action: unscheduled.length > 1 ? "Choose a post" : "Plan a post",
            url:
              unscheduled.length > 1
                ? "/content?state=approved&plan=undated"
                : "/planner?piece=" +
                  unscheduled[0].id +
                  (empty ? "&date=" + empty.date : ""),
          },
        ]
      : []),
    ...(drafts.length > 0 && !unscheduled.length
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
    ...(!items.length && !plans.length
      ? [
          {
            icon: Sparkles,
            title: "Build your first week",
            action: "Get started",
            url: "/week#start",
          },
        ]
      : []),
    ...(!items.length
      ? [
          {
            icon: Radar,
            title: ideas
              ? ideas + (ideas === 1 ? " idea" : " ideas") + " ready to use"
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
          <CreateButton>New post</CreateButton>
        </div>
      </div>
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
            {!items.length && !plans.length && !handoffs.length && !queue.total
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
            {strongest ? "Best engagement by reach" : "Suggested next step"}
          </div>
          {strongest ? (
            <>
              <h2>{strongest.title}</h2>
              <p>
                {rate(strongest).toFixed(1)}% engagement ·{" "}
                {strongest.reach.toLocaleString("en-US")} reached on{" "}
                {strongest.platform}. Try the same opening in another format.
              </p>
              <CreateButton
                className="secondary"
                seed={{
                  title: strongest.title,
                  format: strongest.format === "Reel" ? "Carousel" : "Reel",
                }}
              >
                Reuse this opening <ArrowUpRight size={16} />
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
          {days.map(({ date, label, posts }, i) => (
            <Link
              key={date}
              aria-current={!i ? "date" : undefined}
              aria-label={
                label + " " + date + ", " + posts.length + " upcoming posts"
              }
              href={
                "/planner?date=" +
                date +
                (posts.length ? "&piece=" + posts[0].id : "")
              }
            >
              <span>{label}</span>
              <strong>{Number(date.slice(-2))}</strong>
              <small>
                {posts.length
                  ? posts.length + " post" + (posts.length > 1 ? "s" : "")
                  : "+"}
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
      <Link className="blue inline-block mt-8" href="/team">
        Manage team →
      </Link>
    </Shell>
  );
}
