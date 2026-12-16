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
            </article>
          ))}
        </div>
        <div className={styles.footer}>
          <p>
            Elite Agency includes 3,000 AI credits per paid month. Annual
            billing is $5,990 with 36,000 credits per paid year. Separate
            workspaces require separate plans.
          </p>
          {marketing && <a href="#waitlist">Join the waitlist →</a>}
        </div>
      </div>
    </section>
  );
}
