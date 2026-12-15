import Form from "next/form";
import { workspacePage } from "@/lib/site-metadata";
import StudioEmpty from "@/app/studio-empty";
import { currentAccount } from "@/lib/account";
import PostGallery from "@/app/post-gallery";
import { CreateButton } from "@/app/launch";
import Link from "next/link";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { editorial, labels } from "@/lib/db/editorial";
import { customerProfiles } from "@/lib/db/customers";
import { kinds, intents } from "@/lib/ai/model";
import { Search } from "lucide-react";
export const metadata = workspacePage("Content Library");
export default async function Content({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const s = await context();
  const [{ rows, total, pages, filter: f }, customers] = await Promise.all([
    editorial(s.userId, s.id).search(
      await searchParams,
      (await currentAccount()).active?.id,
    ),
    customerProfiles(s.userId, s.id).list(true),
  ]);
  const reader = customers.find((c) => c.id === f.reader);
  const filtered = !!(f.reader || f.goal || f.q || f.kind);
  const states = { all: "All content", ...labels, archived: "Archived" };
  function url(state: string, page = 1) {
    const q = new URLSearchParams();
    if (state !== "all") q.set("state", state);
    if (f.reader) q.set("reader", f.reader);
    if (f.goal) q.set("goal", f.goal);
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
      {filtered && (
        <div className="row my-4">
          <span className="hint">
            {[
              reader?.name ?? (f.reader ? "Unavailable profile" : null),
              f.goal,
              f.kind,
              f.q,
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
      <PostGallery items={rows} archived={state === "archived"} />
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
