import Shell from "@/app/shell";
import Link from "next/link";
import { redirect } from "next/navigation";
import { context } from "@/lib/context";
import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { contacts } from "@/lib/commerce/contacts";
import { campaignReady } from "@/lib/commerce/mail";
import { store } from "@/lib/commerce/store";
import { emailPlans } from "@/lib/commerce/plans-email";
import Builder from "./builder";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const c = await context(),
    w = c.id;
  if (c.role === "member") redirect("/overview");
  const [rows, stats, { page }, q] = await Promise.all([
    emailPlans(c.userId, w).list(),
    contacts(c.userId, w).stats(),
    store(c.userId, w).read(),
    searchParams,
  ]);
  const segments = rows.filter((r) => !r.steps.length);
  const editing = rows.find((r) => r.id === q.edit && !r.scheduled);
  const preset = segments.find((r) => r.id === q.segment);
  const flow = editing ? !!editing.steps.length : q.new === "flow";
  const edit = editing
    ? { id: editing.id, revision: editing.revision }
    : undefined;
  const ready = campaignReady(w) && page?.published && page.optin;
  async function save(input: unknown) {
    "use server";
    return track("action.audience.flows.save", async () => {
      const a = await context(w);
      return emailPlans(a.userId, w).save(input, edit);
    });
  }
  async function act(form: FormData) {
    "use server";
    return track("action.audience.flows.manage", async () => {
      const a = await context(w),
        api = emailPlans(a.userId, w),
        id = String(form.get("id")),
        rev = Number(form.get("revision"));
      let result = "error";
      try {
        if (form.has("approve")) {
          if (form.has("stop")) {
            if (await api.stop(id, rev)) result = "archived";
          } else if (
            await api.schedule(
              id,
              rev,
              String(form.get("date")),
              String(form.get("zone")),
              Number(form.get("expected")),
            )
          )
            result = "scheduled";
        }
      } catch (error) {
        reportFailure("audience.campaign", error);
      }
      redirect("/audience/flows?result=" + result);
    });
  }
  return (
    <Shell active="/audience/campaigns">
      <div className="eyebrow">Email marketing</div>
      <div className="row">
        <h1>Segments &amp; flows</h1>
        <Link href="/audience/campaigns" className="button secondary">
          Email campaigns
        </Link>
      </div>
      <p>
        Save a group of subscribers, send one campaign or plan a series. For an
        email triggered by signup, use the{" "}
        <Link className="blue" href="/store#sequence">
          welcome sequence
        </Link>
        .
      </p>
      <div className="row mt-6">
        <Link className="button secondary" href="/audience/flows?new=segment">
          New segment
        </Link>
        <Link className="button" href="/audience/flows?new=flow">
          New flow
        </Link>
        <Link className="blue" href="/audience">
          Manage subscribers →
        </Link>
      </div>
      {q.result === "error" && (
        <p role="alert">
          No changes made. Check the audience count, time zone and dates. Every
          send must be within 90 days and more than 24 hours from other
          campaigns.
        </p>
      )}
      {["scheduled", "archived"].includes(q.result) && (
        <p role="status">Plan {q.result}.</p>
      )}
      <div className="columns mt-6">
        <div className="fields self-start">
          {(q.edit && !editing) || (q.segment && !preset) ? (
            <p role="alert">
              This item is unavailable. Choose a saved item or start a new one.
            </p>
          ) : (
            <Builder
              key={[w, q.new, q.segment, q.edit, q.saved, edit?.revision].join(
                ":",
              )}
              save={save}
              tags={stats.tags}
              segments={segments.map(({ id, name, settings, eligible }) => ({
                id,
                name,
                settings,
                eligible,
              }))}
              initial={{
                name: editing?.name ?? "",
                settings: editing?.settings ??
                  preset?.settings ?? {
                    segment: "Everyone",
                    tag: "",
                    exclude: "",
                  },
                steps:
                  editing?.steps ??
                  (flow
                    ? [0, 2].map((day) => ({ day, subject: "", body: "" }))
                    : []),
              }}
            />
          )}
        </div>
        <div id="review" className="fields self-start">
          <h2>Saved audiences &amp; flows</h2>
          <p className="hint">
            Segment counts update with your list. Campaigns and flows copy the
            rules when you create them. Later changes to a saved segment won’t
            change existing drafts.
          </p>
          {!rows.length && (
            <section className="panel fields">
              <strong>{stats.active} subscribed</strong>
              <p>
                Try saving prospects with a workshop tag. Then build a follow-up
                flow for that group.
              </p>
            </section>
          )}
          {rows
            .toSorted(
              (a, b) => Number(b.id === q.saved) - Number(a.id === q.saved),
            )
            .map((r) => (
              <section
                key={r.id}
                className="panel fields"
                style={{ overflowWrap: "anywhere" }}
              >
                <div className="eyebrow">
                  {r.steps.length
                    ? r.scheduled
                      ? "Scheduled flow"
                      : "Flow draft"
                    : "Segment"}
                  {q.saved === r.id ? " · Saved" : ""}
                </div>
                <h3>{r.name}</h3>
                <p>
                  {r.settings.segment}
                  {r.settings.tag && " · " + r.settings.tag}
                  {r.settings.exclude &&
                    " · Excluding " + r.settings.exclude} · {r.eligible}{" "}
                  eligible now
                </p>
                {!r.steps.length && (
                  <div className="row">
                    <Link
                      className="button secondary"
                      href={"/audience/campaigns?segment=" + r.id}
                    >
                      Create campaign
                    </Link>
                    <Link
                      className="button"
                      href={"/audience/flows?new=flow&segment=" + r.id}
                    >
                      Create flow
                    </Link>
                  </div>
                )}
                {r.steps.map((step, i) => (
                  <details key={i} className="inset">
                    <summary>
                      Day {step.day} · {step.subject}
                    </summary>
                    <p style={{ whiteSpace: "pre-wrap" }}>{step.body}</p>
                  </details>
                ))}
                {r.scheduled ? (
                  <p>
                    Start{" "}
                    {r.scheduled.toISOString().slice(0, 16).replace("T", " ")}{" "}
                    UTC · {r.sent} accepted · {r.pending} queued
                  </p>
                ) : (
                  <Link className="blue" href={"/audience/flows?edit=" + r.id}>
                    Edit {r.steps.length ? "flow" : "segment"} →
                  </Link>
                )}
                {!!r.steps.length &&
                  !r.scheduled &&
                  (!ready ? (
                    <Link className="blue" href="/audience/campaigns">
                      Review delivery setup before scheduling →
                    </Link>
                  ) : (
                    <form className="fields" action={act}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="revision" value={r.revision} />
                      <input type="hidden" name="expected" value={r.eligible} />
                      <label>
                        Start time
                        <input type="datetime-local" required name="date" />
                      </label>
                      <label>
                        Time zone
                        <input name="zone" required defaultValue="UTC" />
                      </label>
                      <p className="hint">
                        Each day is 24 hours. All steps must fall within 90
                        days. New subscribers won’t enter this flow. We recheck
                        eligibility before each send.
                      </p>
                      <label className="check">
                        <input type="checkbox" required name="approve" />
                        Approve {r.steps.length} emails for up to {r.eligible}{" "}
                        people
                      </label>
                      <button disabled={!r.eligible || r.eligible > 5000}>
                        Schedule flow
                      </button>
                    </form>
                  ))}
                <details>
                  <summary>
                    {r.scheduled ? "Stop and archive" : "Archive"}
                  </summary>
                  <form action={act} className="fields">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="revision" value={r.revision} />
                    <label className="check">
                      <input type="checkbox" name="approve" required />
                      {r.scheduled
                        ? "Cancel remaining emails. Messages in transit may still arrive."
                        : "Remove this saved item. Existing copies stay unchanged."}
                    </label>
                    <button name="stop" className="secondary">
                      Confirm archive
                    </button>
                  </form>
                </details>
              </section>
            ))}
        </div>
      </div>
    </Shell>
  );
}
