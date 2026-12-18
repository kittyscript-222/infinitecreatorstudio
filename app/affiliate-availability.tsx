import { stripe } from "@/lib/commerce/payments";
import { plans } from "@/lib/commerce/plans";

export function AffiliateAvailability() {
  if (
    stripe() &&
    process.env.STRIPE_WEBHOOK_SECRET &&
    plans().some((p) => p.configured)
  )
    return null;
  return (
    <div className="inset" role="status">
      <strong>Paid checkout is currently unavailable.</strong> Applications and
      referral links still work. Visits alone earn no commission. The 30-day
      window starts when a visitor accepts a referral.
    </div>
  );
}
