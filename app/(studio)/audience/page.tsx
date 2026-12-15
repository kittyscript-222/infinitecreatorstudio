import { track } from "@/lib/trace";
import { workspacePage } from "@/lib/site-metadata";
import StudioEmpty from "@/app/studio-empty";
import { kit, kitReady } from "@/lib/commerce/kit";
import { deliveryReady } from "@/lib/commerce/mail";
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
  searchParams: Promise<{ q?: string; saved?: string; page?: string }>;
}) {
  const s = await context(),
    id = s.id,
    { q: raw, saved, page: n } = await searchParams;
  const page = pageNumber(n),
    q = String(raw || "").slice(0, 254);
  if (s.role === "member") redirect("/overview");
  const rows = await audience(s.userId, id).list(
    q,
    (page - 1) * pageSize,
    pageSize + 1,
  );
  const provider = await kit(s.userId, id).status();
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
        <Link className="button" href="/audience/campaigns">
          Email campaigns →
        </Link>
      </div>
      <p>
        Record permission and where it came from. Instagram conversations never
        add someone to this list. {!deliveryReady() && "Email delivery is off."}{" "}
        <Link className="blue" href="/store">
          Set up double opt-in →
        </Link>
      </p>
      <div className="columns">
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
          <form className="flex gap-2" action="/audience">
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
            params={{ q }}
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
