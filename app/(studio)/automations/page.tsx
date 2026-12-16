import { workspaceLimits } from "@/lib/db/tier";
import { voiceNotes } from "@/lib/db/voice-notes";
import { z } from "zod";
import { workerStatus, jobs } from "@/lib/db/worker";
import { enabled } from "@/lib/publication";
import { campaignReady } from "@/lib/commerce/mail";
import { track } from "@/lib/trace";
import { workspacePage } from "@/lib/site-metadata";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { currentAccount } from "@/lib/account";
import { inbox, live } from "@/lib/db/inbox";
import { policy, type defaults } from "@/lib/reply-rules";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import Rules from "./rules";
export const metadata = workspacePage("Automations");

async function capabilities(user: string, id: string) {
  const delivery = live();
  const auto =
    delivery &&
    (await workspaceLimits(user, id)).automatic &&
    process.env.INSTAGRAM_AUTOMATIC === "true";
  return {
    delivery,
    auto,
    publicReply: auto && process.env.INSTAGRAM_PUBLIC_REPLIES === "true",
  };
}
export default async function Page() {
  const s = await context(),
    id = s.id;
  if (s.role === "member") redirect("/overview");
  const [r, products, { rows }, notes, activity] = await Promise.all([
    inbox(s.userId, id).policy(),
    s.offers(),
    currentAccount(),
    voiceNotes(s.userId, id).list(),
    inbox(s.userId, id).deliveryActivity(),
  ]);
  const available = await capabilities(s.userId, id);
  const runs = await workerStatus();
  const channels = [
    {
      key: "publish",
      name: "Approved Instagram posts",
      ready: enabled() && rows.some((r) => r.expires > new Date()),
      href: "/planner",
      action: "Open calendar",
    },
    {
      key: "agents",
      name: "Automatic replies",
      ready:
        available.auto &&
        r.enabled &&
        r.automatic &&
        rows.some((r) => r.expires > new Date()),
      href: "/agents",
      action: "Review inbox",
    },
    {
      key: "mail",
      name: "Newsletters and welcome emails",
      ready: campaignReady(id),
      href: "/audience/campaigns",
      action: "Review email setup",
    },
  ];
  const count = rows.filter((a) => a.expires.getTime() > Date.now()).length;
  async function saveNote(
    offer: string,
    keyword: string,
    previous: string | null,
    form: FormData,
  ) {
    "use server";
    return track("action.automations.note", async () => {
      const c = await context(id);
      if (c.role === "member" || !(form instanceof FormData))
        return "Ask a workspace admin to change this note.";
      const file = form.get("audio");
      const remove = form.get("remove") === "yes";
      if (!remove && (!file || typeof file === "string" || file.size > 600000))
        return "Choose a shorter recording.";
      const audio = remove
        ? null
        : Buffer.from(await (file as File).arrayBuffer());
      const saved = await voiceNotes(c.userId, id).save(
        offer,
        keyword,
        previous,
        audio,
      );
      if (!saved)
        return "Check the audio and keyword, then refresh to review any changes.";
      revalidatePath("/automations");
      return "";
    });
  }
  async function listen(offer: string, note: string) {
    "use server";
    return track("action.automations.listen", async () => {
      const c = await context(id);
      if (
        c.role === "member" ||
        !z.uuid().safeParse(offer).success ||
        !z.uuid().safeParse(note).success
      )
        return;
      const bytes = await voiceNotes(c.userId, id).read(offer, note);
      if (bytes) return new Uint8Array(bytes);
    });
  }
  async function save(input: typeof defaults, revision: number) {
    "use server";
    return track("action.automations.save", async () => {
      const c = await context(id);
      const data = policy.safeParse(input),
        flags = await capabilities(c.userId, id);
      if (
        !Number.isSafeInteger(revision) ||
        revision < 0 ||
        revision >= 2147483647 ||
        !data.success ||
        c.role === "member"
      )
        return "Check your permissions and reply settings.";
      const v = data.data;
      if (
        (v.automatic && (!flags.auto || !v.enabled)) ||
        (v.acknowledge && (!flags.publicReply || !v.automatic))
      )
        return "Automatic delivery settings changed. Reload to review the available modes.";
      if (!(await inbox(c.userId, id).configure(v, revision)))
        return "Another person saved changes. Reload to review the latest rules.";
      revalidatePath("/agents");
      revalidatePath("/automations");
      return "";
    });
  }
  return (
    <Shell active="/automations">
      <div className="eyebrow">Setup</div>
      <h1>Automations</h1>
      <p>
        Set reply rules for every Instagram account in this workspace.
        Publishing is managed separately.
      </p>
      <section className="panel fields">
        <h2>Delivery status</h2>
        <p className="hint">
          A successful check means the scheduler ran. Check each item for its
          delivery result.
        </p>
        {channels.map((c) => {
          const run = runs.find((j) => j.task === c.key);
          const healthy =
            run?.completed &&
            !run.failures &&
            ["Running", "Last run succeeded"].includes(run.status) &&
            Date.now() - +run.completed <=
              (jobs.find((j) => j.name === c.key)!.seconds + 120) * 1000;
          return (
            <div className="row" key={c.key}>
              <div>
                <strong>{c.name}</strong>
                <p className="hint">
                  {!c.ready
                    ? "Off"
                    : !run
                      ? "Waiting for first check"
                      : healthy
                        ? "Running · last check " +
                          run.completed
                            ?.toISOString()
                            .slice(0, 16)
                            .replace("T", " ") +
                          " UTC"
                        : "Check delayed or retrying"}
                </p>
              </div>
              <Link className="blue" href={c.href}>
                {c.action} →
              </Link>
            </div>
          );
        })}
      </section>
      <div className="actions-inline">
        <span className="chip">
          {available.delivery
            ? "Live delivery configured"
            : "Live delivery off"}
        </span>
        <Link className="blue" href="/settings/instagram">
          {count
            ? count +
              " unexpired " +
              (count === 1 ? "connection" : "connections") +
              " · Check inbox access"
            : rows.length
              ? "Reconnect Instagram"
              : "Connect Instagram"}{" "}
          →
        </Link>
      </div>
      {rows.length > 0 && (
        <details className="panel fields">
          <summary>Instagram activity · last 7 days</summary>
          <p className="hint">
            Counts include direct messages and comments. Confirmed replies
            include those verified manually. Reviews include older unresolved
            sends.
          </p>
          {rows.map((account) => {
            const a = activity.find((item) => item.connection === account.id);
            const remaining = account.expires.getTime() - Date.now();
            return (
              <div key={account.id} className="row">
                <div>
                  <strong>@{account.handle}</strong>
                  <p className="hint">
                    {a?.inbound ?? 0} incoming · {a?.confirmed ?? 0} replies
                    confirmed · {a?.audio ?? 0} voice notes confirmed
                  </p>
                  <p className="hint">
                    {remaining <= 0
                      ? "Connection expired"
                      : remaining < 86400000
                        ? "Access expires within 24 hours"
                        : "Connected until " +
                          account.expires.toISOString().slice(0, 10) +
                          " UTC"}
                  </p>
                </div>
                <div className="actions-inline">
                  {a?.review ? (
                    <Link className="blue" href="/agents">
                      {a.review} to review →
                    </Link>
                  ) : null}
                  {remaining < 86400000 && (
                    <Link className="blue" href="/settings/instagram">
                      Reconnect →
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
          <p className="hint">
            Select the same account in My studio when reviewing a conversation.
          </p>
        </details>
      )}
      <Rules
        key={id}
        connected={count > 0}
        initial={policy.parse(r)}
        revision={r.revision}
        {...available}
        save={save}
        saveNote={saveNote}
        listen={listen}
        products={products.map(
          ({
            id,
            name,
            details,
            price,
            currency,
            keyword,
            archived,
            goal,
          }) => ({
            id,
            name,
            note: notes.find((n) => n.offer === id && n.keyword === keyword)
              ?.id,
            details: details.slice(0, 400),
            price,
            currency,
            keyword,
            archived,
            goal,
          }),
        )}
      />
    </Shell>
  );
}
