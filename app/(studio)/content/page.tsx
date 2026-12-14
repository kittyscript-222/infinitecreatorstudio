import StudioEmpty from "@/app/studio-empty";
import { currentAccount } from "@/lib/account";
import { IntentChip } from "@/app/intent-chip";
import Link from "next/link";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { editorial, labels } from "@/lib/db/editorial";
import { kinds } from "@/lib/ai/model";
import { Search, ArrowRight } from "lucide-react";
export default async function Content({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const s = await context();
  const {
    rows,
    total,
    pages,
    filter: f,
  } = await editorial(s.userId, s.id).search(
    await searchParams,
    (await currentAccount()).active?.id,
  );
  const states = { all: "All content", ...labels, archived: "Archived" };
  function url(state: string, page = 1) {
    const q = new URLSearchParams();
    if (state !== "all") q.set("state", state);
    if (f.kind) q.set("kind", f.kind);
    if (f.q) q.set("q", f.q);
    if (page > 1) q.set("page", String(page));
    return "/content?" + q;
  }
  const state = f.state ?? "all";
  return (
    <Shell active="/content">
      <div className="eyebrow">03 · Publish</div>
      <h1>Content library</h1>
      <div className="row">
        <p>
          Find a draft, compare revisions and collect feedback before
          publishing.
        </p>
        <Link className="button" href="/carousels">
          + New carousel
        </Link>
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
      <form className="panel library-search" key={url(state)} action="/content">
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
        <button>
          <Search size={16} />
          Search
        </button>
      </form>
      <div className="rule">
        {states[state]}
        <span className="ml-auto eyebrow">
          {total} {total === 1 ? "item" : "items"}
        </span>
      </div>
      {rows.map((r) => (
        <Link className="row content-row" key={r.id} href={"/content/" + r.id}>
          <div className="min-w-0">
            <div className="eyebrow">
              {r.platform} · {r.kind} · v{r.version}
            </div>
            <h3>{r.title}</h3>
            {r.scheduled && (
              <span className="hint">
                Planned{" "}
                {r.scheduled.toISOString().slice(0, 16).replace("T", " ")} UTC
              </span>
            )}
          </div>
          <div className="actions-inline">
            <IntentChip intent={r.intent} />
            {state === "archived" ? "Archived" : labels[r.review]}
            <ArrowRight size={16} />
          </div>
        </Link>
      ))}
      {!total &&
        (state === "all" && !f.q && !f.kind ? (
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
            title="No matching posts"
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
