import Sheet from "./sheet";
import css from "../../briefing.module.css";
import Form from "next/form";
import { workspacePage } from "@/lib/site-metadata";
import StudioEmpty from "@/app/studio-empty";
import { currentAccount } from "@/lib/account";
import PostGallery from "@/app/post-gallery";
import { CreateButton } from "@/app/launch";
import Link from "next/link";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { editorial, labels, calendarViews } from "@/lib/db/editorial";
import { customerProfiles } from "@/lib/db/customers";
import { kinds, intents } from "@/lib/ai/model";
import { Search, ScrollText } from "lucide-react";
export const metadata = workspacePage("Content Library");
export default async function Content({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const s = await context();
  const table = (await searchParams).view === "table";
  const board = (await searchParams).view === "board";
  const [{ rows, total, counts, pages, filter: f }, customers] =
    await Promise.all([
      editorial(s.userId, s.id).search(
        await searchParams,
        (await currentAccount()).active?.id,
      ),
      customerProfiles(s.userId, s.id).list(true),
    ]);
  const reader = customers.find((c) => c.id === f.reader);
  const filtered = !!(f.reader || f.goal || f.q || f.kind || f.plan);
  const states = { all: "All content", ...labels, archived: "Archived" };
  function url(state: string, page = 1, plan: string = f.plan ?? "all") {
    const q = new URLSearchParams();
    if (table) q.set("view", "table");
    if (board) q.set("view", "board");
    if (state !== "all") q.set("state", state);
    if (state !== "archived" && plan !== "all") q.set("plan", plan);
    if (f.reader) q.set("reader", f.reader);
    if (f.goal) q.set("goal", f.goal);
    if (f.kind) q.set("kind", f.kind);
    if (f.q) q.set("q", f.q);
    if (page > 1) q.set("page", String(page));
    return "/content?" + q;
  }
  const state = f.state ?? "all";
  const toggle = new URL(url(state, f.page), "https://studio.invalid");
  const compact = new URL(toggle);
  if (table) compact.searchParams.delete("view");
  else compact.searchParams.set("view", "table");
  if (board) toggle.searchParams.delete("view");
  else toggle.searchParams.set("view", "board");
  return (
    <Shell active="/content">
      <div className="eyebrow">03 · Publish</div>
      <h1>Content library</h1>
      <div className="row">
        <p>
          Find a draft, collect feedback and choose a date for your next post.
        </p>
        <div className="actions-inline">
          <Link className="button secondary" href="/reel-scripts">
            <ScrollText size={17} aria-hidden />
            Write reel script
          </Link>
          <CreateButton
            seed={
              (reader && !reader.archived) || f.goal
                ? {
                    title: "",
                    avatarId: reader?.archived ? undefined : reader?.id,
                    intent: f.goal,
                  }
                : undefined
            }
          >
            New post
          </CreateButton>
        </div>
      </div>
      <nav className="tabs" aria-label="Review status">
        {Object.entries(states).map(([key, title]) => (
          <Link
            key={key}
            aria-current={key === state ? "page" : undefined}
            href={url(key)}
            className={"button small " + (state === key ? "" : "secondary")}
          >
            {title}
          </Link>
        ))}
      </nav>
      <Form className="panel library-search" key={url(state)} action="/content">
        {f.plan && <input type="hidden" name="plan" value={f.plan} />}
        {table && <input type="hidden" name="view" value="table" />}
        {board && <input type="hidden" name="view" value="board" />}
        {f.state && <input type="hidden" name="state" value={state} />}
        <input
          name="q"
          aria-label="Search content"
          placeholder="Search titles, topics and captions"
          defaultValue={f.q}
          maxLength={120}
        />
        <select name="kind" defaultValue={f.kind ?? ""} aria-label="Format">
          <option value="">All formats</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {k[0].toUpperCase() + k.slice(1)}
            </option>
          ))}
        </select>
        <select
          name="reader"
          aria-label="Customer profile"
          defaultValue={f.reader ?? ""}
        >
          <option value="">All customers</option>
          {f.reader && !reader && (
            <option value={f.reader}>Unavailable profile</option>
          )}
          {customers.map((c) => (
            <option value={c.id} key={c.id}>
              {c.name}
              {c.archived ? " (archived)" : ""}
            </option>
          ))}
        </select>
        <select
          name="goal"
          aria-label="Content goal"
          defaultValue={f.goal ?? ""}
        >
          <option value="">All goals</option>
          {intents.map((goal) => (
            <option key={goal}>{goal}</option>
          ))}
        </select>
        <button>
          <Search size={16} />
          Search
        </button>
      </Form>
      {state !== "archived" && (
        <nav className="tabs calendar-views" aria-label="Calendar status">
          {Object.entries(calendarViews).map(([key, label]) => (
            <Link
              key={key}
              href={url(state, 1, key)}
              scroll={false}
              className="button small secondary"
              aria-current={(f.plan ?? "all") === key ? "page" : undefined}
            >
              {label}{" "}
              <span className="tabular-nums opacity-80">
                {counts[key as keyof typeof counts]}
              </span>
            </Link>
          ))}
        </nav>
      )}
      {filtered && (
        <div className="row my-4">
          <span className="hint">
            {[
              reader?.name ?? (f.reader ? "Unavailable profile" : null),
              f.goal,
              f.kind,
              f.q,
              f.plan && calendarViews[f.plan],
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <Link
            className="blue"
            href={state === "all" ? "/content" : "/content?state=" + state}
          >
            Clear filters
          </Link>
        </div>
      )}
      <div className="rule">
        {states[state]}
        <span className="ml-auto eyebrow">
          {total} {total === 1 ? "item" : "items"}
        </span>
      </div>
      <div className="actions-inline">
        <Link className="blue" href={compact.pathname + compact.search}>
          {table ? "Gallery view" : "Table view"} →
        </Link>
        <Link className="blue" href={toggle.pathname + toggle.search}>
          {board ? "Gallery view" : "Review board"} →
        </Link>
      </div>
      {table && rows.length ? (
        <Sheet
          key={url(state, f.page) + rows.map((r) => r.id).join(":")}
          rows={rows.map((r) => ({
            id: r.id,
            fields: [
              r.title,
              r.platform,
              r.story ? "Story" : r.kind,
              r.intent,
              state === "archived" ? "Archived" : labels[r.review],
              r.scheduledFor?.toISOString().slice(0, 16).replace("T", " ") ??
                "",
              r.version,
            ],
          }))}
        />
      ) : board && rows.length ? (
        <>
          <p className="hint">
            Current page grouped by approval status. Open a card to review its
            history and change status.
          </p>
          <div className={css.board}>
            {Object.entries(labels).map(([key, label]) => {
              const group = rows.filter((r) => r.review === key);
              return (
                <section key={key} className={css.box}>
                  <strong>
                    {label} · {group.length}
                  </strong>
                  {group.map((r) => (
                    <article key={r.id}>
                      <div className="eyebrow">
                        {r.story ? "Story" : r.kind} · {r.intent}
                      </div>
                      <Link href={"/content/" + r.id}>{r.title} →</Link>
                      <small>
                        {r.platform} ·{" "}
                        {r.scheduledFor
                          ? r.scheduledFor.toISOString().slice(0, 10) + " UTC"
                          : "No date"}{" "}
                        · v{r.version}
                      </small>
                    </article>
                  ))}
                </section>
              );
            })}
          </div>
        </>
      ) : (
        <PostGallery items={rows} archived={state === "archived"} />
      )}
      {!total &&
        (state === "all" && !filtered ? (
          <StudioEmpty
            icon="content"
            title="Your drafts will appear here"
            actions={
              <>
                <Link className="button" href="/carousels">
                  Create a carousel
                </Link>
                <Link className="blue" href="/ideas?compose=1">
                  Start with an idea →
                </Link>
              </>
            }
          >
            Save a draft to keep its versions together, request feedback and
            plan a date.
          </StudioEmpty>
        ) : (
          <StudioEmpty
            icon="search"
            title={
              f.plan === "undated" && counts.all
                ? "No drafts need a date"
                : "No matching posts"
            }
            actions={
              <Link className="blue" href="/content">
                Show all content →
              </Link>
            }
          >
            Try another keyword or clear the filters.
          </StudioEmpty>
        ))}
      {pages > 1 && (
        <div className="tabs">
          {f.page > 1 && <Link href={url(state, f.page - 1)}>← Previous</Link>}{" "}
          Page {f.page} of {pages}{" "}
          {f.page < pages && <Link href={url(state, f.page + 1)}>Next →</Link>}
        </div>
      )}
    </Shell>
  );
}
