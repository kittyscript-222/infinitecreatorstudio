import { handoff, objectionMatches } from "@/lib/client-insights";
import Practice from "./practice";
import { customerProfiles } from "@/lib/db/customers";
import { intelligence } from "@/lib/db/intelligence";
import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { workspacePage } from "@/lib/site-metadata";
import { currentAccount } from "@/lib/account";
import Pager, { pageNumber, pageSize } from "../pager";
import Shell from "@/app/shell";
import Link from "next/link";
import { context } from "@/lib/context";
import { inbox, live } from "@/lib/db/inbox";
import { content } from "@/lib/db/content";
import { conversationAdvice } from "@/lib/client-insights";
import { replyPlan, stages, writeReply } from "@/lib/agent";
import { configured } from "@/lib/ai/provider";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { social } from "@/lib/db/social";
import InboxUpdates from "./inbox-updates";
import Composer from "./composer";
const feedback: Record<string, string> = {
  switched:
    "Instagram account changed. Select the conversation again before continuing.",
  invalid: "Check the fields and remove any banned phrases.",
  stale:
    "Conversation or settings changed, or delivery is unavailable. Check the latest activity and account connection.",
  simulated: "Practice reply recorded. Nothing was sent.",
  sent: "Instagram confirmed delivery.",
  unknown:
    "Delivery is uncertain. Check Instagram before taking further action.",
  saved: "Conversation updated.",
  verified: "Marked as seen in Instagram. No message was sent.",
  unconfirmed: "Replies paused. Check the thread in Instagram before resuming.",
};
async function latestDelivery(
  user: string,
  workspace: string,
  connection?: string,
  channel?: string,
) {
  const rows = await social(user, workspace).lastDeliveries(connection);
  return Math.max(
    0,
    ...rows
      .filter((r) => !channel || channel === r.channel)
      .map((r) => r.received?.getTime() ?? 0),
  );
}

export const metadata = workspacePage("Inbox");
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    lead?: string;
    status?: string;
    q?: string;
    stage?: string;
    channel?: string;
    page?: string;
  }>;
}) {
  const s = await context(),
    id = s.id,
    { connection, rows: accounts } = await currentAccount(),
    db = inbox(s.userId, id, connection),
    {
      lead: key,
      status,
      q: raw,
      stage: filter,
      page: n,
      channel: rawChannel,
    } = await searchParams;
  const q = String(raw || "")
      .trim()
      .replace(/^@/, "")
      .slice(0, 64),
    stage = stages.find((x) => x === filter),
    page = pageNumber(n);
  const channel =
    rawChannel === "DM" || rawChannel === "Comment" ? rawChannel : undefined;
  const params = { q, stage: stage || "", channel: channel || "" };
  const filtered = !!(q || stage || channel || page > 1);
  const handles = new Map(accounts.map((a) => [a.id, a.handle]));
  const watch = connection !== "practice" && accounts.length > 0;
  const back =
    "/agents?" +
    new URLSearchParams({ ...params, page: String(page), lead: key || "" }) +
    "&status=";
  if (s.role === "member") redirect("/overview");
  if (key && !z.uuid().safeParse(key).success) notFound();
  // Read before listing so a delivery during rendering still triggers a notice.
  const since = watch
    ? await latestDelivery(s.userId, id, connection, channel)
    : 0;
  async function checkUpdates() {
    "use server";
    return track("action.agents.checkUpdates", async () => {
      const c = await context(id);
      if (
        c.role === "member" ||
        (await currentAccount()).connection !== connection
      )
        return "changed" as const;
      return (await latestDelivery(c.userId, id, connection, channel)) > since
        ? ("new" as const)
        : ("current" as const);
    });
  }
  const [rows, products, rule, detail, reviews, people] = await Promise.all([
    db.list(stage, q, (page - 1) * pageSize, pageSize + 1, channel),
    s.offers(),
    db.policy(),
    key ? inbox(s.userId, id).detail(key) : undefined,
    db.reviews(),
    customerProfiles(s.userId, id).list(),
  ]);
  if (key && !detail) notFound();
  if (
    connection &&
    detail &&
    detail.lead.connection !== "practice" &&
    detail.lead.connection !== connection
  )
    redirect("/agents");
  const { lead, thread, incoming, attempt } = detail || {};
  const suggestion = conversationAdvice(thread ?? []);
  const brief = handoff(thread ?? []);
  const plan =
    lead && incoming ? replyPlan(incoming, lead, products, rule) : undefined;
  const rev = lead?.revision || 0,
    practice = lead?.connection === "practice",
    version = rule.revision,
    expected = incoming?.id || "",
    offerVersion = plan?.offer
      ? plan.offer.id + ":" + plan.offer.updatedAt.toISOString()
      : "";
  async function resolveDelivery(form: FormData) {
    "use server";
    return track("action.agents.resolveDelivery", async () => {
      const c = await context(id);
      if (!key || c.role === "member") notFound();
      if ((await currentAccount()).connection !== connection)
        redirect("/agents?status=switched");
      const result = String(form.get("result"));
      const ok = await inbox(c.userId, id, connection).review(
        key,
        String(form.get("message")),
        result,
      );
      revalidatePath("/agents");
      redirect(back + (ok ? result : "stale"));
    });
  }
  async function create(form: FormData) {
    "use server";
    return track("action.agents.create", async () => {
      const c = await context(id),
        created = await inbox(c.userId, id).practice(Object.fromEntries(form));
      redirect(created ? "/agents?lead=" + created : "/agents?status=invalid");
    });
  }
  async function update(form: FormData) {
    "use server";
    return track("action.agents.update", async () => {
      const c = await context(id),
        store = inbox(c.userId, id);
      if (!key) notFound();
      if ((await currentAccount()).connection !== connection)
        redirect("/agents?status=switched");
      const remove = form.get("operation") === "remove";
      const ok = remove
        ? await store.remove(key, rev)
        : await store.update(key, rev, {
            ...Object.fromEntries(form),
            paused: form.has("paused"),
          });
      revalidatePath("/pipeline");
      revalidatePath("/agents");
      redirect(ok && remove ? "/agents" : back + (ok ? "saved" : "stale"));
    });
  }
  async function reply(form: FormData) {
    "use server";
    return track("action.agents.reply", async () => {
      if (!key) notFound();
      const c = await context(id);
      if ((await currentAccount()).connection !== connection)
        redirect("/agents?status=switched");
      const result = await inbox(c.userId, id).reply(
        key,
        rev,
        expected,
        version,
        offerVersion,
        String(form.get("body") || ""),
      );
      revalidatePath("/pipeline");
      revalidatePath("/agents");
      redirect(back + result);
    });
  }
  const canUseNotes = !!(
    connection &&
    lead?.connection === connection &&
    !practice &&
    (await objectionNotes(s.userId, id, connection))
  );
  async function write(useNotes: boolean) {
    "use server";
    return track("action.agents.write", async () => {
      if (!configured() || !key) return { error: "AI is unavailable." };
      const c = await context(id),
        store = inbox(c.userId, id);
      if (
        c.role === "member" ||
        (await currentAccount()).connection !== connection
      )
        return { error: feedback.switched };
      const [row, r, offers, p] = await Promise.all([
        store.detail(key),
        store.policy(),
        c.offers(),
        c.profile(),
      ]);
      if (!row?.incoming || row.lead.revision !== rev || row.attempt)
        return { error: "Reload the conversation." };
      const plan = replyPlan(row.incoming, row.lead, offers, r);
      if (plan.reason || !plan.offer)
        return { error: plan.reason || "Select an offer." };
      const notes =
        useNotes === true &&
        connection &&
        row.lead.connection === connection &&
        connection !== "practice"
          ? await objectionNotes(c.userId, id, connection)
          : undefined;
      if (useNotes === true && !notes)
        return { error: "Brand guidance changed. Refresh before drafting." };
      const ledger = content(c.userId, id),
        job = randomUUID(),
        reservation = await ledger.reserve(job, "reply", true);
      if (!reservation.ready) return { error: reservation.error };
      try {
        const text = await writeReply(
          row.incoming.body,
          plan.offer,
          p.voiceSummary || "",
          fetch,
          notes,
          conversationAdvice(row.thread),
        );
        if (await ledger.finishReply(job, row.incoming.id)) return { text };
      } catch (failure) {
        reportFailure("inbox.generate", failure);
        await ledger.finish(job);
      }
      return {
        error:
          "No usable reply. Credit returned. Review this message personally.",
      };
    });
  }
  return (
    <Shell active="/agents">
      <div className="eyebrow">04 · Convert</div>
      <h1>Conversations</h1>
      <div className="row">
        <p>
          Review DMs and private replies to keyword comments. Practice
          conversations stay inside your workspace.
        </p>
        <div className="actions-inline">
          <Link href="/automations" className="button secondary">
            Reply rules
          </Link>
          <Link href="/pipeline" className="button">
            Pipeline
          </Link>
        </div>
      </div>
      {status && Object.hasOwn(feedback, status) && (
        <p role="status">{feedback[status]}</p>
      )}
      {!!reviews.length && (
        <details className="panel fields" open={!key}>
          <summary>
            Check delivery in Instagram ·{" "}
            {reviews.length > 10 ? "10+" : reviews.length}
          </summary>
          <p className="hint">
            Open a conversation to review the original send. Replies wait for
            review. Studio never retries an uncertain delivery.
          </p>
          {reviews.slice(0, 10).map((item) => (
            <Link
              className="row blue"
              key={item.id}
              href={"/agents?lead=" + item.lead + "#delivery-review"}
            >
              <strong>@{item.handle}</strong>
              <span className="hint">
                {handles.get(item.connection) &&
                  "For @" + handles.get(item.connection) + " · "}
                {item.channel} ·{" "}
                {item.sent.toISOString().slice(0, 16).replace("T", " ")} UTC →
              </span>
            </Link>
          ))}
        </details>
      )}
      <div className="columns inbox-columns">
        <section className="panel fields">
          <h2>Conversations</h2>
          <div className="eyebrow">
            {rule.automatic
              ? "Automatic replies enabled"
              : rule.enabled
                ? "Assisted replies on"
                : "Replies off"}{" "}
            · {live() ? "Live sending configured" : "Live sending off"}
          </div>
          {watch && (
            <InboxUpdates
              key={JSON.stringify([id, connection, channel, since])}
              check={checkUpdates}
              filtered={!!(q || stage || page > 1)}
            />
          )}
          <form action="/agents" className="fields">
            <input
              aria-label="Search handles"
              name="q"
              defaultValue={q}
              maxLength={64}
              placeholder="Search by handle"
            />
            {(watch || channel) && (
              <select
                aria-label="Filter by Instagram activity"
                name="channel"
                defaultValue={channel || ""}
              >
                <option value="">All conversations</option>
                <option value="DM">With live DMs</option>
                <option value="Comment">With live comments</option>
              </select>
            )}
            <div className="flex gap-2">
              <select
                aria-label="Filter by stage"
                name="stage"
                defaultValue={stage || ""}
              >
                <option value="">All stages</option>
                {stages.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <button className="secondary shrink-0 whitespace-nowrap">
                Filter
              </button>
            </div>
          </form>
          {filtered && (
            <Link className="blue" href="/agents">
              Clear filters
            </Link>
          )}
          {!rows.length && filtered && <p>No matching conversations</p>}
          <details id="practice" open={!rows.length && !filtered}>
            <summary>+ Practice conversation</summary>
            <form className="fields mt-4" action={create}>
              <label>
                Sample name
                <input
                  name="handle"
                  required
                  maxLength={64}
                  placeholder="Alex"
                />
              </label>
              <label>
                Channel
                <select name="channel">
                  <option>DM</option>
                  <option>Comment</option>
                </select>
              </label>
              <Practice
                examples={Array.from(
                  new Set(
                    people.flatMap((p) =>
                      p.answers.objections.map((o) => o.concern),
                    ),
                  ),
                ).slice(0, 30)}
              />
              <button>Start practice</button>
            </form>
          </details>
          <div className="thread-list">
            {rows.slice(0, pageSize).map((l) => (
              <Link
                className={"thread " + (l.id === key ? "selected" : "")}
                key={l.id}
                href={
                  "/agents?" +
                  new URLSearchParams({
                    ...params,
                    page: String(page),
                    lead: l.id,
                  })
                }
              >
                <strong>@{l.handle}</strong>
                <div className="hint">
                  {l.connection === "practice" ? "Practice · " : ""}
                  {handles.has(l.connection) && (
                    <>For @{handles.get(l.connection)} · </>
                  )}
                  {l.stage} · {l.lastInbound.toISOString().slice(0, 10)}
                </div>
              </Link>
            ))}
          </div>
          <Pager
            path="/agents"
            page={page}
            params={params}
            more={rows.length > pageSize}
          />
          <Link className="blue" href="/settings/instagram">
            Manage Instagram →
          </Link>
        </section>
        {lead ? (
          <section className="panel fields">
            <div className="row">
              <h2>@{lead.handle}</h2>
              <span className="chip chip-accent">
                {practice ? "Practice · " : ""}
                {lead.stage}
              </span>
            </div>
            <div className="eyebrow">
              {handles.has(lead.connection) && (
                <>For @{handles.get(lead.connection)} · </>
              )}
              {lead.turns} of {rule.cap} replies
            </div>
            {suggestion && (
              <p className="inset">
                <strong>Review cue · </strong>
                {suggestion}
              </p>
            )}
            <details className="inset">
              <summary>Conversation handoff</summary>
              {brief.latest ? (
                <>
                  <p>Last inbound · {brief.latest} UTC</p>
                  <p>Messages containing a question mark · {brief.questions}</p>
                  <p>
                    Keyword matches in visible incoming messages ·{" "}
                    {brief.themes.join(" · ") || "No matches"}
                  </p>
                </>
              ) : (
                <p>No incoming messages in this view.</p>
              )}
              <p>
                {lead.blocked
                  ? "Do not contact this account."
                  : detail?.pending
                    ? "Verify delivery before taking action."
                    : lead.paused
                      ? "A person is handling this thread. Check the latest notes before continuing."
                      : "Review the latest message and confirm the lead’s stage."}
              </p>
              {!lead.blocked &&
                objectionMatches(thread ?? [], people).map((m, i) => (
                  <div key={i} className="fields">
                    <strong>Possible objection · {m.name}</strong>
                    <p>{m.concern}</p>
                    <p>{m.answer}</p>
                    <small>
                      {m.score} shared words with a recent message. Check
                      context before using this saved answer.
                    </small>
                  </div>
                ))}
              <Link className="blue" href="/customers">
                Review customer objections →
              </Link>
            </details>
            {detail?.pending && (
              <div className="inset fields" id="delivery-review">
                <strong>
                  {detail.reviews.length
                    ? "Check the original conversation in Instagram"
                    : "Waiting for Instagram"}
                </strong>
                <p className="hint">
                  {detail.reviews.length
                    ? "Record what you see below. Neither option sends a message. Review newer messages manually before continuing."
                    : "Refresh in two minutes if this is still pending."}
                </p>
                {detail.reviews.map((item) => (
                  <form
                    action={resolveDelivery}
                    className="fields"
                    key={item.id}
                  >
                    <input type="hidden" name="message" value={item.id} />
                    <span className="hint">
                      {item.channel} ·{" "}
                      {item.sent.toISOString().slice(0, 16).replace("T", " ")}{" "}
                      UTC
                    </span>
                    <p>{item.body}</p>
                    <div className="actions-inline">
                      <button
                        name="result"
                        value="verified"
                        className="secondary small"
                      >
                        I see it in Instagram
                      </button>
                      <button
                        name="result"
                        value="unconfirmed"
                        className="secondary small"
                      >
                        Unsure · pause replies
                      </button>
                    </div>
                  </form>
                ))}
              </div>
            )}
            {(thread || [])
              .slice()
              .reverse()
              .map((m) => (
                <article className="review-event" key={m.id}>
                  <div className="hint">
                    {m.channel} · {m.automated ? "Automatic · " : ""}
                    {m.state} ·{" "}
                    {m.sent.toISOString().slice(0, 16).replace("T", " ")} UTC
                  </div>
                  <p className="whitespace-pre-wrap">{m.body}</p>
                </article>
              ))}
            <form
              className="fields"
              action={update}
              key={"edit-" + lead.id + rev}
            >
              {!lead.blocked && (
                <>
                  <div className="pair">
                    <label>
                      Stage
                      <select defaultValue={lead.stage} name="stage">
                        {stages.map((stage) => (
                          <option key={stage}>{stage}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Offer
                      <select name="product" defaultValue={lead.product || ""}>
                        <option value="">Match keyword</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label>
                    Private note
                    <textarea name="note" maxLength={1000} rows={2} />
                  </label>
                  <label className="check">
                    <input
                      name="paused"
                      type="checkbox"
                      defaultChecked={lead.paused}
                    />
                    Pause replies
                  </label>
                  <button className="secondary">Update conversation</button>
                </>
              )}
              {practice && (
                <details>
                  <summary>Remove practice conversation</summary>
                  <button name="operation" value="remove">
                    Confirm removal
                  </button>
                </details>
              )}
            </form>
            {plan?.offer && (
              <div className="inset">
                <strong>
                  {plan.offer.name} · {plan.offer.goal}
                </strong>
                <p>{plan.offer.instructions}</p>
              </div>
            )}
            {!plan ? (
              <p className="hint">
                Imported history is read-only. A new incoming message opens the
                reply window.
              </p>
            ) : detail?.pending ? null : attempt || plan.reason ? (
              <p className="hint">
                {attempt ? "Reply status · " + attempt.state : plan.reason}
              </p>
            ) : (
              <Composer
                key={"reply-" + lead.id + rev}
                suggestion={plan.suggestion}
                reply={reply}
                write={write}
                canUseNotes={canUseNotes}
                practice={practice}
                live={live()}
                ai={configured()}
              />
            )}
          </section>
        ) : (
          <section className="panel fields">
            <h2>
              {rows.length ? "Choose a conversation" : "Your inbox is ready"}
            </h2>
            <p>
              Start with a practice DM or keyword comment. Choose a product and
              set its price, goal and instructions before drafting a reply.
            </p>
            <Link href="/offers" className="blue">
              Review offers →
            </Link>
            <Link href="/automations" className="blue">
              Set hours and limits →
            </Link>
          </section>
        )}
      </div>
    </Shell>
  );
}

async function objectionNotes(
  user: string,
  workspace: string,
  profile: string,
) {
  const { value } = await intelligence(user, workspace, profile).brain.read();
  return value?.useAI ? value.objections : undefined;
}
