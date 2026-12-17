import { contacts } from "@/lib/commerce/contacts";
import { reportFailure } from "@/lib/failures";
import { track } from "@/lib/trace";
import { workspacePage } from "@/lib/site-metadata";
import StudioEmpty from "@/app/studio-empty";
import { kit, kitReady } from "@/lib/commerce/kit";
import { campaignReady } from "@/lib/commerce/mail";
import Link from "next/link";
import Pager, { pageNumber, pageSize } from "../pager";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { audience } from "@/lib/db/inbox";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
export const metadata = workspacePage("Audience");
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    saved?: string;
    page?: string;
    tag?: string;
    count?: string;
    total?: string;
  }>;
}) {
  const s = await context(),
    id = s.id,
    { q: raw, saved, page: n, tag: filter, count, total } = await searchParams;
  const page = pageNumber(n),
    q = String(raw || "").slice(0, 254);
  if (s.role === "member") redirect("/overview");
  const tag = String(filter || "").slice(0, 40),
    stats = await contacts(s.userId, id).stats();
  const rows = await audience(s.userId, id).list(
    q,
    (page - 1) * pageSize,
    pageSize + 1,
    tag,
  );
  const provider = await kit(s.userId, id).status();
  async function upload(form: FormData) {
    "use server";
    return track("action.audience.import", async () => {
      const c = await context(id);
      let result = "invalid";
      try {
        const file = form.get("file");
        if (file instanceof File && file.size <= 150000) {
          const batch = await contacts(c.userId, id).importCsv(
            await file.text(),
            String(form.get("source") || ""),
            form.get("consent") === "on",
          );
          if (batch)
            result = "imported&count=" + batch.added + "&total=" + batch.total;
        }
      } catch (e) {
        reportFailure("audience.contacts", e);
      }
      redirect("/audience?saved=" + result);
    });
  }
  async function label(form: FormData) {
    "use server";
    return track("action.audience.labels", async () => {
      const c = await context(id);
      const ok = await contacts(c.userId, id).update(
        String(form.get("id")),
        String(form.get("labels") || ""),
      );
      if (!ok) redirect("/audience?saved=labels");
      revalidatePath("/audience");
    });
  }
  async function sync(form: FormData) {
    "use server";
    return track("action.audience.sync", async () => {
      const c = await context(id);
      const ok = await kit(c.userId, id).configure(
        form.has("disconnect") ? null : String(form.get("token") || ""),
      );
      redirect("/audience?saved=" + (ok ? "kit" : "failed"));
    });
  }
  async function add(form: FormData) {
    "use server";
    return track("action.audience.add", async () => {
      const c = await context(id),
        ok = await audience(c.userId, id).add(Object.fromEntries(form));
      revalidatePath("/audience");
      redirect("/audience?saved=" + (ok ? "yes" : "no"));
    });
  }
  return (
    <Shell active="/audience">
      <div className="eyebrow">04 · Convert</div>
      <div className="row">
        <h1>Audience</h1>
        <Link href="/audience/flows" className="button secondary">
          Segments &amp; flows
        </Link>
        <Link className="button" href="/audience/campaigns">
          Email campaigns →
        </Link>
      </div>
      <p>
        Record permission and where it came from. Instagram conversations never
        add someone to this list.{" "}
        {!campaignReady(id) && "Marketing emails are paused."}{" "}
        <Link className="blue" href="/store">
          Set up double opt-in →
        </Link>
      </p>
      <div className="row inset mt-6">
        <strong>
          {stats.active} subscribed · {stats.inactive} unsubscribed
        </strong>
        <Link className="blue" href="/store#sequence">
          Welcome sequence →
        </Link>
      </div>
      {saved === "labels" && (
        <p role="alert">
          Use up to ten tags of 40 letters, spaces, digits, dashes or
          underscores.
        </p>
      )}
      {saved === "imported" && (
        <p role="status">
          Added {Number(count)} of {Number(total)}. Existing addresses kept
          their original consent status.
        </p>
      )}
      {saved === "invalid" && (
        <p role="alert">
          Import failed. Check file size, columns, duplicate addresses and
          consent. Only import active subscribers.
        </p>
      )}
      <details className="panel mt-6">
        <summary>Import confirmed subscribers from Kit or CSV</summary>
        <form action={upload} className="fields">
          <p className="hint">
            Up to 500 unique addresses per file · 150 KB. Include email.
            Optional columns are first_name, status, tags separated by | and
            custom fields starting with field_. Remove inactive contacts first.
            Existing contacts are skipped. Connected Kit accounts also sync new
            addresses.
          </p>
          <a
            className="blue"
            download="subscribers.csv"
            href="data:text/csv,email%2Cfirst_name%2Cstatus%2Ctags%2Cfield_city%0A"
          >
            Download CSV template
          </a>
          <input
            type="file"
            aria-label="CSV file"
            name="file"
            accept=".csv,text/csv"
            required
          />
          <label>
            Consent source and date
            <input
              name="source"
              minLength={3}
              maxLength={150}
              required
              placeholder="Workshop form, 12 December"
            />
          </label>
          <label className="check">
            <input type="checkbox" name="consent" required />
            Everyone in this file explicitly opted in and is still subscribed.
          </label>
          <button>Import subscribers</button>
        </form>
      </details>
      <div className="columns mt-6">
        <form action={add} className="panel fields">
          <h2>Add someone</h2>
          <label>
            Email
            <input type="email" name="email" required maxLength={254} />
          </label>
          <label>
            First name
            <input name="name" maxLength={100} />
          </label>
          <label>
            How did they opt in?
            <input
              name="source"
              required
              minLength={3}
              maxLength={150}
              placeholder="Workshop signup form, 12 December"
            />
          </label>
          <label className="check consent-label">
            <input
              type="checkbox"
              className="shrink-0"
              required
              name="consent"
            />
            They explicitly agreed to receive email.
          </label>
          <button>Add subscriber</button>
          {saved === "no" && (
            <p role="alert">
              Check the details. Existing and unsubscribed addresses cannot be
              added again.
            </p>
          )}
          {saved === "yes" && <p role="status">Subscriber added</p>}
        </form>
        <section className="panel fields">
          <h2>Latest subscribers</h2>
          <form className="fields" action="/audience">
            <select name="tag" defaultValue={tag} aria-label="Filter by tag">
              <option value="">All tags</option>
              {stats.tags.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <input
              aria-label="Find email"
              placeholder="Search by email"
              name="q"
              defaultValue={q}
            />
            <button className="secondary">Search</button>
          </form>
          {!rows.length && (
            <StudioEmpty
              compact
              icon="audience"
              title={q ? "No addresses found" : "Build your audience"}
              actions={
                q ? (
                  <Link className="blue" href="/audience">
                    Clear search →
                  </Link>
                ) : null
              }
            >
              {q
                ? "Try a different email address."
                : "Add a subscriber who opted in. Record their consent before preparing a campaign."}
            </StudioEmpty>
          )}
          {rows.slice(0, pageSize).map((r) => (
            <article key={r.id} className="review-event">
              <strong>{r.name || r.email}</strong>
              <p>
                {r.email} · {r.status}
              </p>
              <p className="hint">
                {r.source} · Recorded {r.createdAt.toISOString().slice(0, 10)}
              </p>
              {Object.entries(r.attributes).map(([k, v]) => (
                <small className="block break-words" key={k}>
                  {k} · {v}
                </small>
              ))}
              <details>
                <summary>{r.labels.join(" · ") || "Add tags"}</summary>
                <form action={label} className="fields">
                  <input type="hidden" name="id" value={r.id} />
                  <label>
                    Tags, separated by commas
                    <input
                      name="labels"
                      maxLength={430}
                      defaultValue={r.labels.join(", ")}
                    />
                  </label>
                  <button className="secondary small">Save tags</button>
                </form>
              </details>
              {r.status === "Subscribed" && (
                <details>
                  <summary>Unsubscribe</summary>
                  <form
                    action={async () => {
                      "use server";
                      return track("action.audience.unsubscribe", async () => {
                        const c = await context(id);
                        await audience(c.userId, id).unsubscribe(r.id);
                        revalidatePath("/audience");
                      });
                    }}
                  >
                    <button>Confirm unsubscribe</button>
                  </form>
                </details>
              )}
            </article>
          ))}
          <Pager
            path="/audience"
            page={page}
            more={rows.length > pageSize}
            params={{ q, tag }}
          />
        </section>
      </div>
      {s.role === "owner" && (
        <section className="panel fields mt-6">
          <h2>Kit subscriber sync</h2>
          <p>
            New subscribers and their local opt-outs sync to Kit. Before
            marketing email goes out, the studio checks linked Kit contacts and
            applies remote opt-outs here. Disconnecting stops sync and deletes
            the local key. It leaves existing contacts in Kit.
          </p>
          {!kitReady() && <p>Sync is disabled on this server.</p>}
          {saved === "failed" && (
            <p role="alert">Could not save your integration.</p>
          )}
          <form action={sync} className="fields">
            {provider ? (
              <>
                <p>Key saved · {provider.failed} failed syncs</p>
                <button className="secondary" name="disconnect">
                  Disconnect Kit
                </button>
              </>
            ) : (
              <>
                <label>
                  Kit v4 API key
                  <input
                    name="token"
                    autoComplete="off"
                    type="password"
                    minLength={12}
                    maxLength={250}
                    required
                    disabled={!kitReady()}
                  />
                </label>
                <button disabled={!kitReady()}>Connect Kit</button>
              </>
            )}
          </form>
        </section>
      )}
    </Shell>
  );
}
