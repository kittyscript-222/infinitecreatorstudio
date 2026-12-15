import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { z } from "zod";
import { content } from "@/lib/db/content";
import { currentAccount } from "@/lib/account";
import Shell from "@/app/shell";
import Link from "next/link";
import { redirect } from "next/navigation";
import { context } from "@/lib/context";
import { campaigns } from "@/lib/commerce/campaigns";
import { campaignReady } from "@/lib/commerce/mail";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ result?: string; from?: string }>;
}) {
  const c = await context(),
    id = c.id;
  if (c.role === "member") redirect("/overview");
  const rows = await campaigns(c.userId, id).list(),
    { result, from } = await searchParams;
  const source =
    from && z.uuid().safeParse(from).success
      ? await content(c.userId, id).item(from)
      : null;
  const account = (await currentAccount()).active?.id;
  const copy =
    source && (!account || source.data.brandId === account)
      ? source.data
      : null;
  const ready = campaignReady();
  async function act(f: FormData) {
    "use server";
    return track("action.audience.campaigns.act", async () => {
      const actor = await context(id),
        api = campaigns(actor.userId, id);
      const key = String(f.get("campaign"));
      let result = "error";
      try {
        if (f.has("draft") && (await api.save(Object.fromEntries(f))))
          result = "saved";
        else if (f.has("cancel") && (await api.cancel(key)))
          result = "cancelled";
        else if (
          f.has("approve") &&
          (await api.schedule(
            key,
            String(f.get("date")),
            String(f.get("zone")),
          ))
        )
          result = "scheduled";
      } catch (failure) {
        reportFailure("audience.campaign", failure);
        result = "error";
      }
      redirect("/audience/campaigns?result=" + result);
    });
  }
  return (
    <Shell active="/audience/campaigns">
      <div className="eyebrow">04 · Convert</div>
      <div className="row">
        <h1>Email campaigns</h1>
        <Link className="blue" href="/audience">
          Subscriber list →
        </Link>
      </div>
      <p>
        Write a newsletter, review the copy and choose when to send it. Anyone
        who unsubscribes before delivery will be skipped.
      </p>
      {!ready && (
        <p role="status" className="inset">
          Drafts are available. Sending requires a verified email domain, a
          mailing address and a configured feedback webhook.
        </p>
      )}
      {result === "error" && (
        <p role="alert">
          Could not apply this change. Check your time, subscriber count and
          storefront settings, then refresh.
        </p>
      )}
      {["saved", "scheduled", "cancelled"].includes(result || "") && (
        <p role="status">Campaign {result}.</p>
      )}
      <div className="columns mt-6">
        <form
          action={act}
          key={(rows[0]?.id || "new") + (from ?? "")}
          className="panel fields"
        >
          <h2>New newsletter</h2>
          {from && (
            <p role="status">
              {copy
                ? "Adapted from a saved post. Review the subject and message before saving."
                : "Source unavailable for this account."}
            </p>
          )}
          <label>
            Subject
            <input
              required
              name="subject"
              defaultValue={copy?.lines[0]
                .replace(/[\r\n]+/g, " ")
                .slice(0, 140)}
              maxLength={140}
              placeholder="What I learned this week"
            />
          </label>
          <label>
            Message
            <textarea
              required
              name="body"
              defaultValue={copy?.lines.slice(1).join("\n\n")}
              maxLength={10000}
              rows={10}
              placeholder="Write to one reader…"
            />
          </label>
          <p className="hint">
            Your store name, mailing address and unsubscribe link are added
            automatically.
          </p>
          <input type="hidden" name="draft" value="yes" />
          <button>Save for review</button>
        </form>
        <section className="panel fields">
          <h2>Recent campaigns</h2>
          <p className="hint">
            Schedule at least one minute ahead and up to 90 days out. Allow over
            24 hours between campaigns. A published store with signups enabled
            and 1 to 5,000 consenting subscribers is required.
          </p>
          {!rows.length && <p>Your first draft will appear here.</p>}
          {rows.map((r) => (
            <article className="inset fields break-words" key={r.id}>
              <div className="eyebrow">
                {r.cancelled
                  ? "Cancelled"
                  : !r.scheduled
                    ? "Draft"
                    : r.pending
                      ? "Scheduled"
                      : "Finished"}
              </div>
              <h3>{r.subject}</h3>
              <details>
                <summary>Review message</summary>
                <p className="whitespace-pre-wrap">{r.body}</p>
              </details>
              {r.scheduled && (
                <>
                  <p>
                    {r.scheduled.toISOString().slice(0, 16).replace("T", " ")}{" "}
                    UTC · {r.recipients} recipients
                  </p>
                  <p className="hint">
                    Last 30 days · {r.sent} accepted · {r.pending} queued ·{" "}
                    {r.failed} delivery issues · {r.skipped} skipped
                  </p>
                </>
              )}
              {!r.cancelled && (!r.scheduled || r.pending > 0) && (
                <>
                  {!r.scheduled && ready && (
                    <form action={act} className="fields">
                      <input type="hidden" name="campaign" value={r.id} />
                      <label>
                        Send on
                        <input name="date" type="datetime-local" required />
                      </label>
                      <label>
                        Time zone
                        <input
                          name="zone"
                          defaultValue="UTC"
                          maxLength={80}
                          required
                        />
                      </label>
                      <label className="check">
                        <input name="approve" type="checkbox" required />I
                        reviewed this message and approve sending to my
                        subscribed audience.
                      </label>
                      <button>Schedule campaign</button>
                    </form>
                  )}
                  <details>
                    <summary>
                      {r.scheduled ? "Stop remaining sends" : "Discard draft"}
                    </summary>
                    <form action={act}>
                      <input type="hidden" name="campaign" value={r.id} />
                      <p>Messages already in transit may still arrive.</p>
                      <input type="hidden" name="cancel" value="yes" />
                      <button className="secondary">
                        Confirm cancellation
                      </button>
                    </form>
                  </details>
                </>
              )}
            </article>
          ))}
        </section>
      </div>
    </Shell>
  );
}
