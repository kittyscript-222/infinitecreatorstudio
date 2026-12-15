import { track } from "@/lib/trace";
import { report } from "@/lib/commerce/partners";
import { requireSession } from "@/lib/auth";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { money } from "@/lib/commerce/store";
export default async function Partners({
  actor,
  host,
}: {
  actor: string;
  host: string;
}) {
  const { partners, totals, sales } = await report(actor, host);
  async function change(form: FormData) {
    "use server";
    return track("action.ops.partners.change", async () => {
      const user = await requireSession();
      await report(user.id, (await headers()).get("host") || "", {
        op: String(form.get("op")),
        value: String(form.get("value")),
      });
      revalidatePath("/ops");
    });
  }
  return (
    <details className="panel my-6">
      <summary>Affiliates and sales</summary>
      <p>
        Record payouts only after settling them separately. Store orders earn no
        commission.
      </p>
      <form action={change} className="row">
        <input
          required
          name="value"
          pattern={"[a-z0-9\\-]{3,40}"}
          placeholder="Partner code"
          aria-label="Partner code"
        />
        <button name="op" value="create">
          Add affiliate
        </button>
      </form>
      {partners.map((p) => (
        <article className="inset mt-4" key={p.code}>
          <form action={change} className="row">
            <strong>
              {p.code} · {p.rate}% · {p.clicks}{" "}
              {p.clicks === 1 ? "click" : "clicks"}
            </strong>
            <input name="value" value={p.code} type="hidden" />
            <button name="op" value={p.active ? "pause" : "resume"}>
              {p.active ? "Pause" : "Resume"}
            </button>
          </form>
          <input
            aria-label={p.code + " referral link"}
            readOnly
            value={process.env.APP_URL + "/?aff=" + p.code}
          />
          {totals
            .filter((r) => r.affiliate === p.code)
            .map((r) => (
              <p key={r.currency}>
                {r.orders} sales · {money(r.revenue, r.currency)} gross ·{" "}
                {money(r.owed, r.currency)} owed · {money(r.paid, r.currency)}{" "}
                paid
              </p>
            ))}
        </article>
      ))}
      <h2 className="mt-6">Latest sales</h2>
      {sales.map((r) => (
        <form key={r.id} className="row py-3" action={change}>
          <span>
            {r.created_at.toISOString().slice(0, 10)} · {r.kind} ·{" "}
            {money(r.amount, r.currency)} · {r.affiliate || "Direct"}
          </span>
          <span>
            {money(r.commission, r.currency)} · {r.status}
          </span>
          {r.status === "pending" && (
            <details>
              <summary>Record settlement</summary>
              <input name="value" type="hidden" value={r.id} />
              <button name="op" value="paid">
                Mark paid
              </button>
              <button name="op" value="void" className="secondary">
                Void
              </button>
            </details>
          )}
        </form>
      ))}
    </details>
  );
}
