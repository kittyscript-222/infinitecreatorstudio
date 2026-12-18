import { store, money } from "@/lib/commerce/store";
import { storeOrigin } from "@/lib/commerce/origin";
import { canSell } from "@/lib/commerce/payments";
import Form from "next/form";
import {
  periods,
  reportSize,
  reportQuery,
  type ReportParams,
} from "@/lib/report-query";
import { track } from "@/lib/trace";
import { workspacePage } from "@/lib/site-metadata";
import { currentAccount } from "@/lib/account";
import { config, postLink } from "@/lib/instagram";
import { social } from "@/lib/db/social";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { planning } from "@/lib/db/planning";
import { intents, platform } from "@/lib/ai/model";
import { patterns } from "@/lib/calendar";
import { openingAnalysis } from "@/lib/opening-analysis";
import { postOrders, orderValue } from "@/lib/performance-view";
import { change } from "@/lib/measurements";
import SortPosts from "./sort-posts";
import { totals } from "@/lib/performance-report";
import { rankPosts, signals } from "@/lib/performance";
import Link from "next/link";
import {
  Heart,
  MessageCircle,
  Bookmark,
  Send,
  Users,
  ArrowUpRight,
  Activity,
  Camera,
} from "lucide-react";
import { revalidatePath } from "next/cache";
import { examplePosts } from "./sample";
import Welcome, { AddResults } from "./welcome";
import History from "./history";
import Pending from "./pending";
import MetricsEditor from "./metrics-editor";
import Sync from "./sync";
import ImportPosts from "./import-posts";
import Explorer, { ComparePost } from "./explorer";
import { CreateButton } from "@/app/launch";
import css from "./performance.module.css";

const problems: Record<string, string> = {
  access:
    "Instagram access needs to be renewed. Reconnect this account in Instagram settings.",
  permissions:
    "Meta declined access. Check that Instagram Insights is enabled in your Meta login configuration, then reconnect in Instagram settings.",
  limits: "Instagram has paused requests. Imports will retry after a cooldown.",
  temporary:
    "Instagram didn’t return usable results. Your existing results are safe and Studio will retry.",
  storage:
    "Studio couldn’t save the results. Your previous results are still available and Studio will retry.",
  metrics:
    "Instagram declined the requested fields. Check the account and Graph API configuration.",
  partial:
    "Some media metrics are unavailable. Studio checked individual posts where possible. Only posts with complete results can be ranked.",
};
const formats = ["Carousel", "Reel", "Photo", "Story"] as const;
const icons = {
  likes: Heart,
  saves: Bookmark,
  comments: MessageCircle,
  shares: Send,
  reach: Users,
};
const sourceLabel = (r: { external: string | null; supplemented: boolean }) =>
  r.supplemented
    ? "Completed manually"
    : r.external?.startsWith("ig:")
      ? "Synced"
      : r.external?.includes(":csv:")
        ? "CSV"
        : "Manual";
const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumSignificantDigits: 4,
});
const num = (n: number) => n.toLocaleString("en-US");
export const metadata = workspacePage("Performance Analytics");
export default async function Performance({
  searchParams,
}: {
  searchParams: Promise<
    ReportParams & {
      invalid?: string;
      manual?: string;
      page?: string;
      sort?: string;
      format?: string;
      days?: string;
    }
  >;
}) {
  const s = await context(),
    id = s.id,
    { active, rows: connections } = await currentAccount(),
    account = active?.id,
    [params, pending] = await Promise.all([
      searchParams,
      connections.length && !active?.manual
        ? social(s.userId, id).pendingPosts(account)
        : [],
    ]),
    { invalid, manual } = params;
  const query = reportQuery(params);
  const { days, sort, q, channel, goal, from, to, invalidDates } = query;
  const {
    rows: eligible,
    covered,
    benchmark,
    choices,
    format,
    matched,
    batch,
    previous,
  } = await planning(s.userId, id).performance(
    query,
    account,
    pending.map((p) => p.external),
  );
  const count = benchmark.count,
    offset = (batch - 1) * reportSize;
  const rangeLabel =
    matched > reportSize
      ? "Posts " +
        num(offset + 1) +
        "–" +
        num(offset + eligible.length) +
        " of " +
        num(matched)
      : "";
  const waiting = pending
    .filter((p) => !covered.has(p.external))
    .map((p) => ({ ...p, permalink: postLink(p.permalink) }))
    .sort((a, b) => b.published.localeCompare(a.published));

  const selected = connections.filter((c) => !account || c.id === account),
    ready = selected.filter((c) => c.expires > new Date());
  const enabled = process.env.INSTAGRAM_INSIGHTS === "true" && !!config(),
    manager = s.role !== "member",
    sync = manager && enabled && ready.length > 0;
  const last = ready
    .map((c) => c.insightsAt)
    .sort((a, b) => Number(a) - Number(b))[0];
  const automatic = ready.some(
    (c) =>
      (!c.insightsAt || +c.insightsAt < Date.now() - 3600000) &&
      (!c.sync || +c.sync < Date.now() - 300000),
  );
  const filtered = rankPosts(eligible, benchmark).ranked.map((row) => ({
    ...row,
    rank: row.post.position,
  }));
  const prior = previous.length ? totals(previous) : null;
  const subset = filtered.map((r) => r.post);
  const { reach, total, average } = totals(subset);
  const groups = patterns(subset);
  const report = {
    subtitle: [
      active ? "@" + active.handle : "All accounts",
      format || "All formats",
      days
        ? "Last " + days + " days"
        : from || to
          ? (from || "Start") + " – " + (to || "Today") + " UTC"
          : "All dates",
      channel,
      goal,
      q && "“" + q + "”",
      rangeLabel,
      postOrders[sort],
    ]
      .filter(Boolean)
      .join(" · "),
    benchmark: count,
    bestId: filtered[0]?.post.id,
    sort,
    next: filtered[0]?.next ?? "",
  };
  if (sort !== "rank")
    filtered.sort(
      (a, b) => orderValue(b.post, sort) - orderValue(a.post, sort),
    );
  const pages = Math.ceil(filtered.length / 12),
    page = Math.max(
      1,
      Math.min(pages, Number.parseInt(params.page ?? "") || 1),
    );
  const visible = filtered.slice((page - 1) * 12, page * 12);
  const shop = store(s.userId, id);
  const [sales, storefront] =
    manager && visible.length
      ? await Promise.all([
          shop.byPost(visible.map((r) => r.post.id)),
          canSell() ? shop.read() : null,
        ])
      : ([[], null] as const);
  const shopHandle =
    storefront?.page?.published &&
    storefront.page.ready &&
    storefront.products.length
      ? storefront.page.handle
      : null;
  const changes = new Map(
    (visible.length
      ? await planning(s.userId, id).changes(
          visible.map((r) => r.post.id),
          account,
        )
      : []
    ).map((row) => [row.id, row]),
  );
  function href(
    f = format,
    order = sort,
    p = 1,
    range = days,
    set = batch,
    custom = true,
  ) {
    return (
      "/performance?" +
      new URLSearchParams({
        q,
        channel,
        goal,
        from: custom ? from : "",
        to: custom ? to : "",
        batch: String(set),
        format: f,
        sort: order,
        page: String(p),
        days: String(range),
      })
    );
  }
  return (
    <Shell active="/performance">
      <div id="performance-start" className={"row " + css.title}>
        <div>
          <div className="eyebrow">03 · Publish</div>
          <h1>Post performance</h1>
          {active && <p>Instagram · @{active.handle}</p>}
        </div>
        {count > 0 && (
          <div className="actions">
            <AddResults />
          </div>
        )}
      </div>
      {enabled || active || !manager ? (
        <section className={"panel row " + css.status}>
          <div className={css.connection}>
            <div className={css.icon}>
              <Camera size={22} />
            </div>
            <div>
              <strong>
                {sync
                  ? "Instagram Insights"
                  : active?.manual
                    ? "Manual profile"
                    : !manager
                      ? "Shared results"
                      : active?.expired
                        ? "Reconnect Instagram"
                        : "Automatic imports"}
              </strong>
              <p className="hint">
                {sync
                  ? (last
                      ? "Last synced " +
                        last.toISOString().slice(0, 16).replace("T", " ") +
                        " UTC. "
                      : "") +
                    (process.env.CRON_SECRET &&
                    process.env.VERCEL_ENV === "production"
                      ? "Daily background sync. "
                      : "") +
                    "Checks up to 200 recent posts when you open Analytics, at most once an hour."
                  : !manager
                    ? "Workspace managers can refresh connected accounts."
                    : active?.manual
                      ? "Manual profiles don’t have Insights access. Connect a Creator or Business account to import posts."
                      : !enabled
                        ? "Instagram Insights isn’t enabled here yet. You can still add past results below."
                        : selected.length
                          ? "Reconnect your account to resume imports."
                          : "Connect a professional Instagram account to import posts automatically."}
              </p>
              {sync &&
                ready.map(
                  (c) =>
                    c.insightsIssue && (
                      <p key={c.id} role="status" className="hint">
                        @{c.handle} · {problems[c.insightsIssue]}
                        {c.insightsIssue === "permissions" && (
                          <Link className="blue" href="/settings/instagram">
                            {" "}
                            Review account access →
                          </Link>
                        )}
                      </p>
                    ),
                )}
              {sync &&
                !automatic &&
                ready.some(
                  (c) =>
                    !c.insightsIssue &&
                    c.sync &&
                    (!c.insightsAt || c.sync > c.insightsAt),
                ) && (
                  <p className="hint">
                    Still waiting for the latest import. If it doesn’t finish,
                    check Insights permissions and refresh after five minutes.
                  </p>
                )}
              {sync && ready.length !== selected.length && (
                <p className="hint">
                  Expired accounts were excluded from refresh.
                </p>
              )}
              {manager && (
                <Link className="blue hint" href="/settings/instagram">
                  {sync ? "Manage connections" : "Instagram settings"} →
                </Link>
              )}
            </div>
          </div>
          {sync && (
            <Sync
              workspace={id}
              connection={account ?? ""}
              key={id + account}
              automatic={automatic}
            />
          )}
        </section>
      ) : (
        <p className={css.introduction}>
          Track Instagram and TikTok posts here. Automatic Instagram sync is
          currently off.
        </p>
      )}
      {!!waiting.length && (
        <Pending
          key={id + account}
          workspace={id}
          account={account ?? ""}
          posts={waiting}
          expanded={!count}
        />
      )}
      {!count ? (
        waiting.length ? null : (
          <Welcome data={examplePosts()} />
        )
      ) : (
        <>
          <Form
            action="/performance"
            scroll={false}
            role="search"
            aria-label="Search post history"
            className={css.archive}
            key={JSON.stringify([q, channel, goal, from, to, days, format])}
          >
            <input type="hidden" name="format" value={format} />
            <input type="hidden" name="sort" value={sort} />
            <input type="hidden" name="days" value={days} />
            <label>
              Search posts
              <input
                name="q"
                type="search"
                placeholder="Search by hook or title"
                maxLength={120}
                defaultValue={q}
              />
            </label>
            <label>
              Platform
              <select name="channel" defaultValue={channel}>
                <option value="">All platforms</option>
                {platform.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label>
              Goal
              <select name="goal" defaultValue={goal}>
                <option value="">All goals</option>
                {intents.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </label>
            <label>
              From (UTC)
              <input type="date" name="from" defaultValue={from} />
            </label>
            <label>
              Through (UTC)
              <input type="date" name="to" defaultValue={to} />
            </label>
            <div className="actions">
              <button type="submit">Apply filters</button>
              {days ||
              format ||
              q ||
              channel ||
              goal ||
              from ||
              to ||
              invalidDates ? (
                <Link className="blue" href="/performance" scroll={false}>
                  Clear filters
                </Link>
              ) : null}
            </div>
          </Form>
          {invalidDates && (
            <p role="alert">
              Choose valid dates with the start on or before the end.
            </p>
          )}
          {rangeLabel && (
            <nav className="panel row" aria-label="Report sets">
              <div>
                <strong>{rangeLabel}</strong>
                <p className="hint">
                  Totals, charts and exports cover this set. Narrow your dates
                  for a smaller report.
                </p>
              </div>
              <div className="actions">
                {batch > 1 && (
                  <Link
                    className="blue"
                    scroll={false}
                    href={href(format, sort, 1, days, batch - 1)}
                  >
                    ← Previous set
                  </Link>
                )}
                {offset + eligible.length < matched && (
                  <Link
                    className="blue"
                    scroll={false}
                    href={href(format, sort, 1, days, batch + 1)}
                  >
                    Next set →
                  </Link>
                )}
              </div>
            </nav>
          )}
          <div
            className={css.totals}
            role="group"
            aria-label="Performance totals"
          >
            {(
              [
                ["Posts", filtered.length, previous.length],
                ["Total reach", reach, prior?.reach],
                ["Interactions", total, prior?.total],
                ["Engagement", average, prior?.average],
              ] as const
            ).map(([label, n, before]) => {
              const percent = label === "Engagement";
              const exact = percent
                ? filtered.length
                  ? n.toFixed(2) + "%"
                  : "—"
                : num(n);
              const short =
                exact.length > 9
                  ? compact.format(n) + (percent ? "%" : "")
                  : exact;
              const delta =
                prior && before !== undefined
                  ? percent
                    ? change(Math.round((n - before) * 100) / 100, " pts")
                    : change(n - before)
                  : null;
              return (
                <div key={label}>
                  <div className="eyebrow">{label}</div>
                  <strong title={exact}>{short}</strong>
                  {delta && (
                    <small
                      title={
                        "Previous " +
                        days +
                        " days · " +
                        (percent ? before?.toFixed(2) + "%" : num(before ?? 0))
                      }
                    >
                      {delta} <span>vs prior</span>
                    </small>
                  )}
                </div>
              );
            })}
          </div>
          {prior && (
            <p className={css.benchmark}>
              Compared with {previous.length}{" "}
              {previous.length === 1 ? "post" : "posts"} from the previous{" "}
              {days} days. Counts are lifetime totals, so older posts have had
              more time. Engagement changes are in percentage points.
            </p>
          )}
          <div className="row">
            <div className={css.filters} aria-label="Published in">
              {[0, ...periods].map((d) => (
                <Link
                  key={d}
                  scroll={false}
                  href={href(format, sort, 1, d, 1, false)}
                  aria-current={!from && !to && days === d ? "true" : undefined}
                >
                  {d ? d + " days" : "All dates"}
                </Link>
              ))}
            </div>
            <div className={css.filters} aria-label="Post format">
              {["", ...choices].map((f) => (
                <Link
                  key={f}
                  href={href(f, sort, 1, days, 1)}
                  scroll={false}
                  aria-current={format === f ? "true" : undefined}
                >
                  {f || "All formats"}
                </Link>
              ))}
            </div>
          </div>
          {(matched !== count || rangeLabel) && (
            <p className="hint">
              Totals and patterns reflect your filters. Ranks and scores still
              compare all {count} posts.
            </p>
          )}
          <Explorer
            key={JSON.stringify([
              id,
              account,
              days,
              format,
              q,
              channel,
              goal,
              from,
              to,
              batch,
              rangeLabel && sort,
            ])}
            report={report}
            posts={filtered.map(({ post: p, engagement, rank, score }) => {
              const handle = connections.find(
                (c) => c.id === p.sourceConnection,
              )?.handle;
              return {
                id: p.id,
                title: p.title,
                source: sourceLabel(p),
                channel: [p.platform, handle && "@" + handle, p.format]
                  .filter(Boolean)
                  .join(" · "),
                published: p.published.toISOString(),
                reach: p.reach,
                likes: p.likes,
                saves: p.saves,
                comments: p.comments,
                shares: p.shares,
                engagement,
                rank,
                score,
              };
            })}
          >
            <div className={"row " + css.heading}>
              <h2>Post rankings</h2>
              <details className={css.explain}>
                <summary>How scoring works</summary>
                <p>
                  Rank compares engagement across all measured posts in this
                  account view. Engagement adds likes, comments, saves and
                  shares, then divides by reach. Total reach adds each post’s
                  reach, so people can count more than once.
                </p>
                <p>
                  5/10 matches the combined engagement rate. Double that earns
                  10. We round to the nearest point with a minimum of 1. Zero
                  interactions score 1. A single post with interactions starts
                  at 5. Filters keep the same rankings.
                </p>
                <p>
                  Comparisons describe the numbers. Timing, audience size and
                  distribution can all affect a result.
                </p>
              </details>
            </div>
            <div className="row">
              <span className="hint">
                {matched} of {count} posts
              </span>
              {matched > 1 && <SortPosts sort={sort} />}
            </div>
            {!filtered.length && (
              <section className={css.empty}>
                <h3>No posts match these filters</h3>
                <Link href="/performance" scroll={false} className="blue">
                  Show all posts →
                </Link>
              </section>
            )}
            <div className={css.stack}>
              {visible.map(
                ({
                  post: r,
                  rank,
                  engagement,
                  count,
                  score,
                  worked,
                  lagged,
                  next,
                  focus,
                }) => {
                  const reading = changes.get(r.id);
                  const counts = {
                    likes: r.likes,
                    comments: r.comments,
                    shares: r.shares,
                    reach: r.reach,
                    saves: r.saves,
                  };
                  const opening = openingAnalysis(r, eligible);
                  const synced = r.external?.startsWith("ig:"),
                    handle = connections.find(
                      (c) => c.id === r.sourceConnection,
                    )?.handle;
                  return (
                    <article key={r.id} className={"panel " + css.card}>
                      <header>
                        <b className={css.rank}>#{rank}</b>
                        <div>
                          <div className={css.meta}>
                            {r.platform} {handle && "· @" + handle} · {r.format}{" "}
                            · {r.published.toISOString().slice(0, 10)} ·{" "}
                            {sourceLabel(r)}{" "}
                            {r.intent !== "Unclassified" && " · " + r.intent}
                          </div>
                          <h3>{r.title}</h3>
                        </div>
                        <div className={css.score}>
                          <strong>
                            {score}
                            <small>/10</small>
                          </strong>
                          <div>
                            <span style={{ width: score * 10 + "%" }} />
                          </div>
                        </div>
                      </header>
                      <div className={css.metrics}>
                        <div>
                          <span>
                            <Activity size={15} />
                            Engagement
                          </span>
                          <b>{engagement.toFixed(2)}%</b>
                          <small>{num(count)} interactions</small>
                        </div>
                        {(["reach", ...signals] as const).map((key) => {
                          const Icon = icons[key];
                          return (
                            <div
                              key={key}
                              className={
                                sort === key || sort === key + "Rate"
                                  ? css.highlight
                                  : undefined
                              }
                            >
                              <span>
                                <Icon size={15} />
                                {key}
                              </span>
                              <b>{num(r[key])}</b>
                              {sort === key + "Rate" && (
                                <small>
                                  {orderValue(r, sort).toFixed(2)} per 1,000
                                </small>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {(r.reach < 100 ||
                        benchmark.count < 3 ||
                        +r.published > Date.now() - 86400000) && (
                        <p className="hint">
                          Early result · A new post, small reach or few
                          comparisons can make a rating change quickly.
                        </p>
                      )}
                      <div className={css.notes}>
                        {[
                          ["What worked", worked],
                          ["Where it lagged", lagged],
                          ["Try next", next],
                        ].map(([name, note]) => (
                          <div key={name}>
                            <strong>{name}</strong>
                            <p>{note}</p>
                          </div>
                        ))}
                      </div>
                      {reading && reading.revision === r.revision && (
                        <History
                          published={r.published}
                          current={{ ...counts, at: r.updatedAt.toISOString() }}
                          previous={reading.history}
                        />
                      )}
                      {opening && (
                        <details className={css.opening}>
                          <summary>
                            Analyze the opening · {opening.title}
                          </summary>
                          {opening.evidence && <p>{opening.evidence}</p>}
                          <p>{opening.test}</p>
                          <p className="hint">
                            {opening.evidence
                              ? "This comparison"
                              : "A comparison"}{" "}
                            uses this report set, the same account view,
                            platform and format, with at least three other posts
                            in each group. Only posts at least a day old with
                            reach of 100 or more count.{" "}
                            {opening.evidence
                              ? "Topic and distribution can also affect engagement."
                              : "There isn’t enough history for that comparison yet."}
                          </p>
                        </details>
                      )}
                      <div className="row">
                        <div className="actions">
                          <CreateButton
                            className="small"
                            seed={{
                              title: r.title,
                              format:
                                r.format === "Reel" || r.format === "Story"
                                  ? r.format
                                  : "Carousel",
                              intent: r.intent,
                              platform: r.platform,
                              followUp: {
                                id: r.id,
                                focus,
                                reference: postLink(r.permalink) ?? undefined,
                              },
                            }}
                          >
                            Draft follow-up
                          </CreateButton>
                          <Link
                            className="blue"
                            href={"/week?post=" + r.id + "#campaign-topic"}
                          >
                            Plan a campaign →
                          </Link>
                          <ComparePost id={r.id} />
                          {(!synced || (manager && r.supplemented)) && (
                            <MetricsEditor
                              key={r.revision}
                              title={r.title}
                              account={account ?? ""}
                              workspace={id}
                              target={{
                                type: "edit",
                                id: r.id,
                                revision: r.revision,
                              }}
                              initial={counts}
                            />
                          )}
                        </div>
                        <Link className="blue" href={"/ideas?expand=" + r.id}>
                          Expand idea{" "}
                          <ArrowUpRight size={16} className="inline" />
                        </Link>
                        {postLink(r.permalink) && (
                          <a
                            className="blue"
                            href={postLink(r.permalink)!}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            View on Instagram ↗
                          </a>
                        )}
                        {sales
                          .filter((g) => g.post === r.id)
                          .map((g) => (
                            <strong key={g.currency}>
                              {money(Number(g.amount), g.currency)} gross ·{" "}
                              {g.n} tracked {g.n === 1 ? "order" : "orders"}
                            </strong>
                          ))}
                        {shopHandle && (
                          <details>
                            <summary>Track store sales</summary>
                            <p className="hint">
                              Share this link with this post. Paid orders
                              through the link appear here. Revoked orders are
                              excluded. A shared link cannot prove what caused
                              the sale.
                            </p>
                            <label>
                              Store link for this post
                              <input
                                readOnly
                                value={
                                  process.env.APP_URL +
                                  "/s/" +
                                  shopHandle +
                                  "?ref=" +
                                  storeOrigin(id, r.id)
                                }
                              />
                            </label>
                          </details>
                        )}
                        <details>
                          <summary>Remove</summary>
                          <p className="hint">
                            This only removes the result from Studio.{" "}
                            {synced && "The next import can restore it."} Metric
                            history and store attribution will also be removed.
                            Paid orders stay in Store.
                          </p>
                          <form
                            action={async () => {
                              "use server";
                              return track(
                                "action.performance.remove",
                                async () => {
                                  const c = await context(id);
                                  if (
                                    (await currentAccount()).active?.id !==
                                    account
                                  )
                                    throw Error("Account changed");
                                  await planning(c.userId, id).remove(
                                    r.id,
                                    account,
                                    r.revision,
                                  );
                                  revalidatePath("/performance");
                                },
                              );
                            }}
                          >
                            <button>Confirm removal</button>
                          </form>
                        </details>
                      </div>
                    </article>
                  );
                },
              )}
            </div>
            {pages > 1 && (
              <nav className="row" aria-label="Post pages">
                {page > 1 && (
                  <Link className="blue" href={href(format, sort, page - 1)}>
                    ← Previous
                  </Link>
                )}
                <span>
                  Page {page} of {pages}
                </span>
                {page < pages && (
                  <Link className="blue" href={href(format, sort, page + 1)}>
                    Next →
                  </Link>
                )}
              </nav>
            )}
          </Explorer>
          {groups.length > 0 && (
            <section className="panel my-6">
              <h2>Patterns by format</h2>
              {groups.map((row) => (
                <div className="row py-3 border-b" key={row.key}>
                  <div>
                    <strong>{row.key}</strong>
                    <p className="hint">
                      {row.n} posts · {row.per} saves per 1,000 reached ·{" "}
                      {row.engagement}% engagement
                    </p>
                  </div>
                  <Link className="blue" href={"/ideas?expand=" + row.best}>
                    Expand most saved post →
                  </Link>
                </div>
              ))}
            </section>
          )}
        </>
      )}
      <ImportPosts
        key={id + account}
        workspace={id}
        account={account ?? ""}
        handle={active?.handle}
      />
      <details
        id="single-post"
        open={!!invalid || manual === "1"}
        className="panel my-6"
      >
        <summary>+ Add past post</summary>
        <form action="/api/performance" method="post" className="fields mt-5">
          <input type="hidden" name="workspace" value={id} />
          <input type="hidden" name="account" value={account ?? ""} />
          <label>
            Hook
            <input name="title" required maxLength={160} />
          </label>
          <div className="choices">
            <label>
              Published
              <input type="datetime-local" required name="published" />
            </label>
            <label>
              Time zone
              <input
                required
                name="zone"
                defaultValue="UTC"
                placeholder="America/New_York"
              />
            </label>
            {(
              [
                ["platform", account ? ["Instagram"] : platform],
                ["format", formats],
                ["intent", intents],
              ] as const
            ).map(([key, options]) => (
              <label key={key}>
                {key}
                <select name={key}>
                  {options.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="choices">
            {["reach", "likes", "saves", "shares", "comments"].map((k) => (
              <label key={k}>
                {k}
                <input
                  type="number"
                  name={k}
                  min={k === "reach" ? 1 : 0}
                  required
                  defaultValue={k === "reach" ? undefined : 0}
                />
              </label>
            ))}
          </div>
          {invalid && (
            <p role="alert">
              {invalid === "changed"
                ? "Account changed. Check the selected profile and enter the post again."
                : "Check the values, past date and time zone. Avoid ambiguous daylight saving hours."}
            </p>
          )}
          <button>Log post</button>
        </form>
      </details>
    </Shell>
  );
}
