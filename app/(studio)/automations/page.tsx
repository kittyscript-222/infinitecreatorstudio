import { workspacePage } from "@/lib/site-metadata";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { inbox, live } from "@/lib/db/inbox";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import Link from "next/link";
export const metadata = workspacePage("Automations");
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const s = await context(),
    id = s.id,
    { saved } = await searchParams;
  if (s.role === "member") redirect("/overview");
  const [r, products] = await Promise.all([
    inbox(s.userId, id).policy(),
    s.offers(),
  ]);
  const revision = r.revision;
  const allowAuto = live() && process.env.INSTAGRAM_AUTOMATIC === "true";
  async function save(form: FormData) {
    "use server";
    const c = await context(id);
    const level = form.get("level");
    if (
      !["manual", "assisted", "automatic"].includes(String(level)) ||
      (level === "automatic" && !allowAuto)
    )
      redirect("/automations?saved=no");
    const ok = await inbox(c.userId, id).configure(
      {
        ...Object.fromEntries(form),
        enabled: level !== "manual",
        automatic: level === "automatic" && allowAuto,
        acknowledge:
          form.has("acknowledge") &&
          level === "automatic" &&
          allowAuto &&
          process.env.INSTAGRAM_PUBLIC_REPLIES === "true",
      },
      revision,
    );
    revalidatePath("/agents");
    revalidatePath("/automations");
    redirect("/automations?saved=" + (ok ? "yes" : "no"));
  }
  return (
    <Shell active="/automations">
      <div className="eyebrow">Setup</div>
      <h1>Automations</h1>
      <p>
        Set reply hours and decide when a person should take over. Automatic
        replies are off until you enable them.
      </p>
      <div className="columns">
        <form key={revision} className="panel fields" action={save}>
          <h2>Inbox rules</h2>
          <label>
            Reply mode
            <select
              name="level"
              defaultValue={
                !r.enabled
                  ? "manual"
                  : r.automatic && allowAuto
                    ? "automatic"
                    : "assisted"
              }
            >
              <option value="manual">Manual · pause agent replies</option>
              <option value="assisted">Assisted · review each reply</option>
              <option value="automatic" disabled={!allowAuto}>
                Autopilot · eligible conversations only
              </option>
            </select>
          </label>
          <p className="hint">
            These rules apply to every connected account in this workspace.
            Publishing permissions are separate.
          </p>
          <label className="check">
            <input
              type="checkbox"
              name="acknowledge"
              defaultChecked={r.acknowledge}
              disabled={
                !live() ||
                process.env.INSTAGRAM_AUTOMATIC !== "true" ||
                process.env.INSTAGRAM_PUBLIC_REPLIES !== "true"
              }
            />
            After a successful automatic keyword DM, reply publicly with
            “Thanks. I sent you a private message.”
          </label>
          <p className="hint">
            When enabled, private comment replies use the offer description. DMs
            share the latest message, voice summary and offer instructions with
            Anthropic and use one credit. Ambiguous requests go to a person.
            Automatic replies require server activation.
          </p>
          <label>
            Time zone
            <input
              name="zone"
              required
              defaultValue={r.zone}
              placeholder="America/New_York"
            />
          </label>
          <div className="pair">
            <label>
              Start hour
              <input
                type="number"
                name="opens"
                min={0}
                max={23}
                defaultValue={r.opens}
                required
              />
            </label>
            <label>
              End hour
              <input
                type="number"
                name="closes"
                min={1}
                max={24}
                defaultValue={r.closes}
                required
              />
            </label>
          </div>
          <p className="hint">
            Use 0 to 24 for all day. Replies close 24 hours after an inbound
            message, even during business hours.
          </p>
          <label>
            Maximum replies per conversation
            <input
              type="number"
              min={1}
              max={10}
              name="cap"
              required
              defaultValue={r.cap}
            />
          </label>
          <button>Save rules</button>
          {saved === "no" && (
            <p role="alert">
              Check the time zone and hours. Reload if someone else saved
              changes.
            </p>
          )}
          {saved === "yes" && <span role="status">Rules saved</span>}
        </form>
        <section className="panel fields">
          <div className="eyebrow">
            {live() ? "Live delivery configured" : "Live delivery off"}
          </div>
          <h2>Comment keywords</h2>
          <p>
            One matching keyword selects a product for a private reply. Multiple
            matches require review. A person handles sensitive messages.
          </p>
          {products.map((o) => (
            <div key={o.id} className="row">
              <strong>{o.name}</strong>
              <span className="chip chip-accent">
                {o.keyword || "No keyword"}
              </span>
            </div>
          ))}
          <Link className="blue" href="/offers">
            Manage products and keywords →
          </Link>
          <Link href="/agents" className="button secondary">
            Test a conversation
          </Link>
        </section>
      </div>
    </Shell>
  );
}
