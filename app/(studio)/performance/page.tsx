import { currentAccount } from "@/lib/account";
import { randomUUID } from "node:crypto";
import { IntentChip } from "@/app/intent-chip";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { planning } from "@/lib/db/planning";
import { intents, platform } from "@/lib/ai/model";
import { instant, rate, patterns } from "@/lib/calendar";
import { z } from "zod";
import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
const count = z.coerce.number().int().min(0).max(2000000000);
const formats = ["Carousel", "Reel", "Photo", "Story"] as const;
const schema = z.object({
  title: z.string().trim().min(2).max(160),
  published: z.string(),
  zone: z.string(),
  platform: z.enum(platform),
  format: z.enum(formats),
  intent: z.enum(intents),
  reach: count.min(1),
  likes: count,
  saves: count,
  shares: count,
  comments: count,
});
export default async function Performance({
  searchParams,
}: {
  searchParams: Promise<{ invalid?: string }>;
}) {
  const s = await context(),
    id = s.id,
    { active } = await currentAccount(),
    account = active?.id,
    rows = await planning(s.userId, id).stats(account),
    { invalid } = await searchParams;
  rows.sort((a, b) => rate(b) - rate(a));
  async function add(data: FormData) {
    "use server";
    const c = await context(id),
      p = schema.safeParse(Object.fromEntries(data));
    if (account !== (await currentAccount()).active?.id)
      redirect("/performance");
    if (!p.success || (account && p.data.platform !== "Instagram"))
      redirect("/performance?invalid=1");
    const { zone, ...values } = p.data;
    let published: Date;
    try {
      published = instant(values.published, zone);
    } catch {
      redirect("/performance?invalid=1");
    }
    if (published > new Date()) redirect("/performance?invalid=1");
    await planning(c.userId, id).add({
      ...values,
      published,
      external: account ? "recorded:" + account + ":" + randomUUID() : null,
    });
    revalidatePath("/performance");
    if (invalid) redirect("/performance");
  }
  return (
    <Shell active="/performance">
      <div className="eyebrow">03 · Publish</div>
      <h1>What actually landed</h1>
      {active && <p>Instagram · @{active.handle}</p>}
      <p>
        Log published posts and compare interactions as a percentage of reach.
        Expand your strongest posts into new ideas.
      </p>
      <Link className="blue" href="/settings/instagram">
        Instagram sync settings →
      </Link>
      <details open={!!invalid || !rows.length} className="panel my-6">
        <summary>+ Add past post</summary>
        <form action={add} className="fields mt-5">
          <label>
            Hook
            <input name="title" required maxLength={160} />
          </label>
          <div className="choices">
            <label>
              Published
              <input type="datetime-local" required name="published" />
            </label>
            <label>
              Time zone
              <input
                required
                name="zone"
                defaultValue="UTC"
                placeholder="America/New_York"
              />
            </label>
            {(
              [
                ["platform", account ? ["Instagram"] : platform],
                ["format", formats],
                ["intent", intents],
              ] as const
            ).map(([key, options]) => (
              <label key={key}>
                {key}
                <select name={key}>
                  {options.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="choices">
            {["reach", "likes", "saves", "shares", "comments"].map((k) => (
              <label key={k}>
                {k}
                <input
                  type="number"
                  name={k}
                  min={k === "reach" ? 1 : 0}
                  required
                  defaultValue={k === "reach" ? undefined : 0}
                />
              </label>
            ))}
          </div>
          {invalid && (
            <p role="alert">
              Check the values, past date and time zone. Avoid ambiguous
              daylight saving hours.
            </p>
          )}
          <button>Log post</button>
        </form>
      </details>
      {rows.length > 0 && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Recent posts", rows.length],
              [
                "Avg engagement",
                (rows.reduce((n, r) => n + rate(r), 0) / rows.length).toFixed(
                  1,
                ) + "%",
              ],
              ["Top post format", rows[0].format],
              ["Top post goal", rows[0].intent],
            ].map(([k, v]) => (
              <div className="panel metric" key={k}>
                <div className="eyebrow">{k}</div>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <section className="panel my-6">
            <div className="eyebrow">Patterns by format</div>
            <h2>What your audience saved</h2>
            <p className="hint">
              Compare saves per 1,000 accounts reached. Formats need at least
              three posts. Timing and reach can also affect results.
            </p>
            {patterns(rows).length === 0 && (
              <p>Log three posts of the same format to start comparing.</p>
            )}
            {patterns(rows).map((row) => (
              <div className="row py-3 border-b" key={row.key}>
                <div>
                  <strong>{row.key}</strong>
                  <p className="hint">
                    {row.n} posts · {row.per} saves per 1,000 reached ·{" "}
                    {row.engagement}% engagement
                  </p>
                </div>
                <Link className="blue" href={"/ideas?expand=" + row.best}>
                  Expand most saved post →
                </Link>
              </div>
            ))}
          </section>
          <div className="rule">
            Your published posts{" "}
            <span className="eyebrow ml-auto">Strongest first · last 200</span>
          </div>
          {rows.map((r) => (
            <section key={r.id} className="row py-5 border-b">
              <div>
                <IntentChip intent={r.intent} />{" "}
                {r.external && !r.external.startsWith("recorded:")
                  ? "Synced · "
                  : ""}
                {r.platform} · {r.format} ·{" "}
                {r.published.toISOString().slice(0, 10)}
                <h3>{r.title}</h3>
                <p>
                  Reach {r.reach} · Likes {r.likes} · Saves {r.saves} · Shares{" "}
                  {r.shares} · Comments {r.comments}
                </p>
              </div>
              <div>
                <strong>{rate(r).toFixed(1)}%</strong>
                <br />
                <Link className="blue" href={"/ideas?expand=" + r.id}>
                  Expand idea →
                </Link>
                <details>
                  <summary>Remove</summary>
                  <form
                    action={async () => {
                      "use server";
                      const c = await context(id);
                      await planning(c.userId, id).remove(r.id);
                      revalidatePath("/performance");
                    }}
                  >
                    <button>Confirm removal</button>
                  </form>
                </details>
              </div>
            </section>
          ))}
        </>
      )}
    </Shell>
  );
}
