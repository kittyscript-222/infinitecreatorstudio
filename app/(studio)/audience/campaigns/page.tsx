import { emailPlans } from "@/lib/commerce/plans-email";
import { options } from "@/lib/commerce/letters";
import Composer from "./composer";
import { configured } from "@/lib/ai/provider";
import { contacts } from "@/lib/commerce/contacts";
import { store, money } from "@/lib/commerce/store";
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
import { campaignReady, emailSetup } from "@/lib/commerce/mail";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    result?: string;
    segment?: string;
    from?: string;
    edit?: string;
    copyId?: string;
  }>;
}) {
  const c = await context(),
    id = c.id;
  if (c.role === "member") redirect("/overview");
  const rows = await campaigns(c.userId, id).list(),
    { result, from, edit, copyId, segment } = await searchParams;
  const [{ page }, stats, plans] = await Promise.all([
    store(c.userId, id).read(),
    contacts(c.userId, id).stats(),
    emailPlans(c.userId, id).list(),
  ]);
  const segments = plans
    .filter((p) => !p.steps.length)
    .map(({ id, name, eligible, settings }) => ({
      id,
      name,
      eligible,
      settings,
    }));
  const preset = segments.find((s) => s.id === segment);
  const selected = rows.find((r) => r.id === (edit || copyId));
  const editing =
    !!edit && selected && !selected.cancelled && !selected.scheduled;
  const sendable = campaignReady(id) && page?.published && page.optin;
  const source =
    from && z.uuid().safeParse(from).success
      ? await content(c.userId, id).item(from)
      : null;
  const account = (await currentAccount()).active?.id;
  const copy =
    source && (!account || source.data.brandId === account)
      ? source.data
      : null;
  const ready = campaignReady(id);
  async function act(f: FormData) {
    "use server";
    return track("action.audience.campaigns.act", async () => {
      const actor = await context(id),
        api = campaigns(actor.userId, id);
      const key = String(f.get("campaign"));
      let result = "error";
      try {
        if (f.has("cancel") && (await api.cancel(key))) result = "cancelled";
        else if (
          f.has("approve") &&
          (await api.schedule(
            key,
            String(f.get("date")),
            String(f.get("zone")),
            Number(f.get("revision")),
            Number(f.get("expected")),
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
        <Link href="/audience/flows" className="button secondary">
          Segments &amp; flows
        </Link>
        <Link className="blue" href="/audience">
          Subscriber list →
        </Link>
      </div>
      <p>
        Write a newsletter, review the copy and choose when to send it. Anyone
        who unsubscribes before delivery will be skipped.
      </p>
      {!ready && (
        <section role="status" className="inset fields">
          <strong>Drafts are available. Sending is paused.</strong>
          <p>
            Complete these settings before publishing your signup form or
            sending newsletters.
          </p>
          <ul>
            {emailSetup(id)
              .filter((step) => !step.ok)
              .map((step) => (
                <li key={step.label}>○ {step.label}</li>
              ))}
          </ul>
        </section>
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
      <div className="row mt-6">
        <span>
          {stats.active} subscribed ·{" "}
          {rows.filter((r) => !r.scheduled && !r.cancelled).length} recent
          drafts
        </span>
        <Link className="blue" href="/store#sequence">
          Signup &amp; welcome sequence →
        </Link>
        {(selected || from) && (
          <Link href="/audience/campaigns" className="blue">
            New newsletter →
          </Link>
        )}
      </div>
      {ready && !sendable && (
        <p className="inset">
          Enable signups and publish your storefront before scheduling.
        </p>
      )}
      {from && (
        <p role="status">
          {copy
            ? "Adapted from a saved post. Check your message before saving."
            : "Source unavailable for this account."}
        </p>
      )}
      {segment && !preset ? (
        <p role="alert">
          This segment is no longer available.{" "}
          <Link href="/audience/flows">Choose another segment</Link>
        </p>
      ) : (
        <Composer
          segments={segments}
          key={[
            id,
            account,
            edit,
            copyId,
            selected?.revision,
            from,
            segment,
          ].join(":")}
          workspace={id}
          account={account}
          ai={configured()}
          tags={stats.tags}
          brand={page?.name || "Your store"}
          initial={
            selected
              ? {
                  subject: selected.subject,
                  body: selected.body,
                  settings: selected.settings,
                  ...(editing
                    ? { id: selected.id, revision: selected.revision }
                    : {}),
                }
              : {
                  settings: options.parse(preset?.settings ?? {}),
                  subject:
                    copy?.lines[0].replace(/[\r\n]+/g, " ").slice(0, 140) ?? "",
                  body: copy?.lines.slice(1).join("\n\n") ?? "",
                }
          }
        />
      )}
      <div>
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
              <div className="row">
                <h3>{r.subject}</h3>
                <Link
                  className="blue"
                  href={
                    "/audience/campaigns?" +
                    (!r.scheduled && !r.cancelled ? "edit" : "copyId") +
                    "=" +
                    r.id
                  }
                >
                  {!r.scheduled && !r.cancelled ? "Edit draft" : "Duplicate"}
                </Link>
              </div>
              {r.settings.alternate && (
                <p>Subject B · {r.settings.alternate}</p>
              )}
              <p className="hint">
                {r.settings.segment}
                {r.settings.exclude && " · Excluding " + r.settings.exclude}
                {r.settings.tag ? " · " + r.settings.tag : ""} ·{" "}
                {r.scheduled ? r.recipients : r.eligible}{" "}
                {r.scheduled ? "recipients" : "currently eligible"} ·{" "}
                {r.settings.theme}
              </p>
              {r.scheduled && r.settings.alternate && (
                <p>
                  A · {r.accepted_a} accepted &nbsp; B · {r.accepted_b} accepted
                </p>
              )}
              {r.orders.map((o) => (
                <p key={o.currency + o.variant}>
                  Subject {o.variant} · {o.orders} paid orders ·{" "}
                  {money(o.total, o.currency)} via store link
                </p>
              ))}
              <details>
                <summary>Review message</summary>
                <p>{r.settings.preheader}</p>
                <p className="whitespace-pre-wrap">{r.body}</p>
                {r.settings.button && (
                  <p>
                    {r.settings.button} →{" "}
                    {r.settings.destination === "Store"
                      ? "Store"
                      : r.settings.link}
                  </p>
                )}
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
                  {!r.scheduled && sendable && (
                    <form action={act} className="fields">
                      <input type="hidden" name="campaign" value={r.id} />
                      <input type="hidden" name="revision" value={r.revision} />
                      <input type="hidden" name="expected" value={r.eligible} />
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
                        reviewed this message and approve sending to my selected
                        audience of {r.eligible} subscribers.
                      </label>
                      <button
                        disabled={
                          r.eligible < (r.settings.alternate ? 2 : 1) ||
                          r.eligible > 5000
                        }
                      >
                        Schedule campaign
                      </button>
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
