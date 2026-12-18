import { monthlyPlans } from "@/lib/pricing";
import styles from "./pricing.module.css";

export default function Pricing({
  marketing = false,
}: {
  marketing?: boolean;
}) {
  return (
    <section
      id="pricing"
      className={styles.section}
      aria-labelledby="pricing-title"
    >
      <div id={marketing ? "agency" : "elite"} className={styles.inner}>
        <div className={styles.kicker}>
          {marketing ? "Planned pricing" : "Workspace plans"}
        </div>
        <h2 id="pricing-title">Choose your plan</h2>
        <p>Monthly pricing in USD per workspace.</p>
        <div className={styles.grid}>
          {Object.entries(monthlyPlans).map(([key, plan]) => (
            <article
              key={key}
              className={key === "ELITE_MONTH" ? styles.elite : undefined}
            >
              <div className={styles.kicker}>{plan.audience}</div>
              <h3>{plan.name}</h3>
              <div className={styles.price}>
                <strong>${plan.dollars}</strong> / month
              </div>
              <p>{plan.description}</p>
              <ul className={styles.benefits}>
                <li>
                  {plan.brands} managed {plan.brands === 1 ? "brand" : "brands"}
                </li>
                <li>
                  {plan.credits.toLocaleString("en-US")} AI credits per paid
                  month
                </li>
                <li>Brand Brain and Content Director</li>
                <li>AI video editing and multi-format campaigns</li>
                {plan.automatic && (
                  <li>Competitor tracking and post revenue insights</li>
                )}
                {key === "ELITE_MONTH" && (
                  <li>Client profitability and deadline alerts</li>
                )}
                {plan.automatic && <li>Advanced Instagram automations</li>}
                {key === "ELITE_MONTH" && (
                  <>
                    <li>Client review portals</li>
                    <li>White-label reports</li>
                  </>
                )}
              </ul>
            </article>
          ))}
        </div>
        <div className={styles.footer}>
          <p>
            Elite Agency annual billing is $5,990 with 36,000 credits per paid
            year. Separate workspaces require separate plans.
          </p>
          {marketing && <a href="#waitlist">Join the waitlist →</a>}
        </div>
      </div>
    </section>
  );
}
