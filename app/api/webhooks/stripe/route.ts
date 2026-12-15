import { track } from "@/lib/trace";
import { receive } from "@/lib/commerce/payments";
import { billingEvent } from "@/lib/commerce/plans";
export function POST(req: Request) {
  return track("api.webhooks.stripe.POST", async () => {
    return receive(req, false, billingEvent);
  });
}
