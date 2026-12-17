import FreshFeed from "../fresh-feed";
import { configured } from "@/lib/ai/provider";
import { track } from "@/lib/trace";
import { workspacePage } from "@/lib/site-metadata";
import StudioEmpty from "@/app/studio-empty";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import Shell from "@/app/shell";
import { currentAccount } from "@/lib/account";
import { context } from "@/lib/context";
import Form from "next/form";
import { intents, platform } from "@/lib/ai/model";
import { ideaBank, ideaFilters } from "@/lib/db/idea-bank";
import { editorial } from "@/lib/db/editorial";
import Collection from "../collection";
import Feed from "./feed";
import "./ideas.css";

export const metadata = workspacePage("Idea Bank");
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    example?: string;
    hook?: string;
    from?: string;
    expand?: string;
    compose?: string;
    goal?: string;
    origin?: string;
    channel?: string;
    q?: string;
    page?: string;
  }>;
}) {
  const { example, hook, from, expand, compose, goal, page } =
    await searchParams;
  if (example || from || expand || compose === "1")
    return <Collection kind="idea" {...{ example, hook, from, expand }} />;
  const { id, userId, role } = await context();
  const account = (await currentAccount()).active?.id;
  const filters = ideaFilters.parse(await searchParams);
  const filtered = !!(
    filters.group ||
    filters.related ||
    filters.q ||
    filters.channel ||
    filters.origin
  );
  const selected = z.enum(intents).optional().catch(undefined).parse(goal);
  const feed = await ideaBank(userId, id, account).feed(
    selected,
    z.coerce.number().int().positive().catch(1).parse(page),
    filters,
  );
  function href(n: number, goal: string = selected ?? "All") {
    const params = new URLSearchParams();
    if (goal !== "All") params.set("goal", goal);
    if (filters.channel) params.set("channel", filters.channel);
    if (filters.origin) params.set("origin", filters.origin);
    if (filters.group) params.set("group", filters.group);
    if (filters.related) params.set("related", "1");
    if (filters.q) params.set("q", filters.q);
    if (n > 1) params.set("page", String(n));
    return params.size ? "/ideas?" + params : "/ideas";
  }
  async function share(pieceId: string, name: string, revision: number) {
    "use server";
    return track("action.ideas.label", async () => {
      const c = await context(id);
      if (
        c.userId !== userId ||
        c.role === "member" ||
        (await currentAccount()).active?.id !== account
      )
        return false;
      const ok = await ideaBank(c.userId, c.id, account).label(
        pieceId,
        name,
        revision,
      );
      if (ok) revalidatePath("/ideas");
      return ok;
    });
  }
  async function remove(key: string, sequence: number) {
    "use server";
    return track("action.ideas.remove", async () => {
      const c = await context(id);
      if (
        c.userId !== userId ||
        (await currentAccount()).active?.id !== account
      )
        return false;
      const db = editorial(userId, id);
      const row = (await db.detail(z.uuid().parse(key)))?.piece;
      if (row?.kind !== "idea" || (account && row.data.brandId !== account))
        return false;
      const result = await db.act({
        id: key,
        sequence,
        action: "archive",
        note: "Removed from Idea Bank",
      });
      if ("error" in result) return false;
      for (const path of ["/ideas", "/trends", "/overview", "/content"])
        revalidatePath(path);
      return true;
    });
  }
  return (
    <Shell active="/ideas">
      <FreshFeed snapshot={crypto.randomUUID()} />
      <div className="eyebrow">01 · Research</div>
      <h1>Ready to re-create</h1>
      <div className="bank-intro">
        <p>
          Every idea is tagged with the job it does. Build it as a designed
          carousel, or as a talking head script that runs up to 60 seconds.
        </p>
        <Link className="button secondary" href="/trends">
          Research more trends
        </Link>
      </div>
      <nav className="bank-tabs" aria-label="Filter saved ideas">
        {["All", ...intents].map((g) => (
          <Link
            key={g}
            scroll={false}
            aria-current={g === (selected ?? "All") ? "page" : undefined}
            href={href(1, g)}
          >
            {g}
          </Link>
        ))}
        <Link className="bank-compose" href="/ideas?compose=1">
          Create &amp; browse drafts →
        </Link>
      </nav>
      <Form action="/ideas" className="bank-search" key={href(1)}>
        {selected && <input type="hidden" name="goal" value={selected} />}
        <input
          type="search"
          name="q"
          aria-label="Search Idea Bank"
          placeholder="Search hooks, topics and captions"
          defaultValue={filters.q}
          maxLength={120}
        />
        <select
          name="channel"
          aria-label="Idea platform"
          defaultValue={filters.channel ?? ""}
        >
          <option value="">All platforms</option>
          {platform.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <select
          name="origin"
          aria-label="Idea source"
          defaultValue={filters.origin ?? ""}
        >
          <option value="">All sources</option>
          <option value="radar">Trend Radar</option>
          <option value="studio">Studio drafts</option>
        </select>
        <button>Find ideas</button>
        <details
          style={{ gridColumn: "1 / -1" }}
          open={!!(filters.related || filters.group)}
        >
          <summary>Related terms and shared collections</summary>
          <div className="fields">
            <label className="check">
              <input
                type="checkbox"
                name="related"
                value="1"
                defaultChecked={!!filters.related}
              />
              Include related terms such as price, budget and cost
            </label>
            {role !== "member" && (
              <label>
                Shared collection
                <select name="group" defaultValue={filters.group}>
                  <option value="">All shared collections</option>
                  {feed.groups.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
            )}
            <small>
              Choose filters, then select Find ideas. Shared labels are visible
              to managers on all devices.
            </small>
          </div>
        </details>
      </Form>
      <div className="row my-4">
        <span className="hint">
          {feed.total} {feed.total === 1 ? "idea" : "ideas"} · Choose an
          opening, then a format.
        </span>
        {(filtered || selected) && (
          <Link className="blue" href="/ideas">
            Clear filters
          </Link>
        )}
      </div>
      {feed.rows.length ? (
        <Feed
          share={role === "member" ? undefined : share}
          sharedNames={feed.groups}
          workspace={id}
          account={account}
          ai={configured()}
          key={userId + id + account + href(feed.page)}
          storage={"ics:ideas:" + userId + ":" + id + ":" + (account ?? "all")}
          rows={feed.rows}
          remove={remove}
        />
      ) : (
        <StudioEmpty
          icon="ideas"
          title={
            filtered
              ? "No matching ideas"
              : selected
                ? "No saved " + selected + " ideas yet"
                : "Save your first idea"
          }
          actions={
            filtered || selected ? (
              <Link className="blue" href="/ideas">
                Show all ideas →
              </Link>
            ) : (
              <Link className="button" href="/trends">
                Explore Trend Radar →
              </Link>
            )
          }
        >
          {filtered || selected
            ? "Try another opening or clear the filters to see your entire bank."
            : "Save a hook in Trend Radar or create your own idea. Both appear here with their alternative openings."}
        </StudioEmpty>
      )}
      {feed.pages > 1 && (
        <nav className="bank-pages" aria-label="Saved ideas pages">
          {feed.page > 1 && <Link href={href(feed.page - 1)}>← Previous</Link>}
          {feed.page} of {feed.pages}
          {feed.page < feed.pages && (
            <Link href={href(feed.page + 1)}>Next →</Link>
          )}
        </nav>
      )}
    </Shell>
  );
}
