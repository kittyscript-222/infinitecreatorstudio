import { AffiliateAvailability } from "@/app/affiliate-availability";
import { revalidatePath } from "next/cache";
import { AffiliateForm, CopyLink, ShareKit } from "@/app/affiliate-controls";
import { requireSession } from "@/lib/auth";
import {
  applyPartner,
  myPartner,
  partnerStatement,
} from "@/lib/commerce/partners";
import { reportFailure } from "@/lib/failures";
import { track } from "@/lib/trace";
import { money } from "@/lib/commerce/store";
import css from "@/app/affiliate.module.css";

export default async function Referrals({ userId }: { userId: string }) {
  const rows = await myPartner(userId);
  const partner = rows[0];
  const statement =
    partner?.decision === "approved" ? await partnerStatement(userId) : [];
  const sales = statement.filter((s) => s.period === "30d");
  const first = sales.reduce((n, s) => n + Number(s.first_sales), 0);
  const payments = sales.reduce((n, s) => n + Number(s.sales), 0);
  const history = statement.filter((s) => s.period !== "30d");
  async function apply(form: FormData) {
    "use server";
    return track("action.billing.applyPartner", async () => {
      const user = await requireSession();
      if (user.id !== userId || form.get("agree") !== "yes")
        return { error: "Refresh this page and confirm the referral terms." };
      try {
        if (
          !(await applyPartner(
            user.id,
            String(form.get("code")).trim().toLowerCase(),
          ))
        )
          return {
            error:
              "Use a different code or check that your account email is verified.",
          };
        revalidatePath("/billing");
        return { notice: "Application sent." };
      } catch (error) {
        reportFailure("affiliate.apply", error);
        return { error: "Could not submit your application. Try again." };
      }
    });
  }
  return (
    <section className={`panel my-6 ${css.member}`} id="affiliates">
      <div className="eyebrow blue mb-3">Affiliate program</div>
      <h2>Earn 20% on referrals</h2>
      <AffiliateAvailability />
      <p>
        Share your link after approval. When someone accepts your referral and
        checks out within 30 days, you earn 20% on paid Studio plans, renewals
        and credit packs while your link is active. A $99 payment earns $19.80.
      </p>
      <p>
        Refunds reduce earnings. Self-referrals and creator store orders are
        excluded. The team reviews commissions and pays you separately.
      </p>
      {!partner ? (
        <AffiliateForm action={apply}>
          <label>
            Choose a referral code
            <input
              name="code"
              placeholder="your-name"
              minLength={3}
              maxLength={40}
              required
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              title="Use lowercase letters, numbers and single hyphens."
            />
            <small>3–40 lowercase letters, numbers or hyphens</small>
          </label>
          <label className="check">
            <input type="checkbox" required name="agree" value="yes" />I agree
            to these terms and will disclose my commission when sharing.
          </label>
          <button>Apply to join</button>
        </AffiliateForm>
      ) : (
        <>
          <div className={css.line}>
            <strong>{partner.code}</strong>
            <span className={css.tag}>
              {partner.active
                ? "Active"
                : partner.decision === "pending"
                  ? "Awaiting approval"
                  : partner.decision === "declined"
                    ? "Application declined"
                    : "Paused"}
            </span>
          </div>
          {partner.active ? (
            <div className="mt-4">
              <CopyLink link={process.env.APP_URL + "/?aff=" + partner.code} />
              <ShareKit link={process.env.APP_URL + "/?aff=" + partner.code} />
              <p>
                Include a disclosure when sharing, such as “I earn a commission
                if you purchase through this link.”
              </p>
            </div>
          ) : (
            <p>
              {partner.decision === "pending"
                ? "Check back here for your link after review."
                : "This code is not earning new commissions."}
            </p>
          )}
          {partner.decision === "approved" && (
            <>
              <div className="eyebrow mb-3">
                {partner.clicks} accepted{" "}
                {partner.clicks === "1" ? "visit" : "visits"} in 30 days
              </div>
              <p>
                {first} first {first === 1 ? "purchase" : "purchases"} ·{" "}
                {payments} eligible {payments === 1 ? "payment" : "payments"} in
                30 days. Renewals and earlier visits can contribute to payments.
              </p>
              {history.length > 0 && (
                <details className="inset my-4">
                  <summary>
                    Commission and payout history · last 12 months
                  </summary>
                  <p>
                    Months in UTC. Sales reflect refunds and disputes. Payouts
                    appear in the month the team recorded them.
                  </p>
                  {history.map((s) => (
                    <div key={s.period + s.currency}>
                      <strong>
                        {s.period} · {s.currency.toUpperCase()}
                      </strong>
                      <p>
                        {s.sales} eligible{" "}
                        {s.sales === "1" ? "payment" : "payments"} ·{" "}
                        {money(Number(s.earned), s.currency)} commission ·{" "}
                        {money(Number(s.paid), s.currency)} paid
                      </p>
                    </div>
                  ))}
                </details>
              )}
              {rows.map((row) =>
                row.currency ? (
                  <div className={css.stats} key={row.currency}>
                    <div>
                      Lifetime sales<strong>{row.orders}</strong>
                    </div>
                    <div>
                      Pending review
                      <strong>{money(Number(row.owed), row.currency)}</strong>
                    </div>
                    <div>
                      Paid to date
                      <strong>{money(Number(row.paid), row.currency)}</strong>
                    </div>
                  </div>
                ) : (
                  <small key="empty">
                    Your first eligible sale will appear here.
                  </small>
                ),
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
