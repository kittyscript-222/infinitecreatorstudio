import { receive } from "@/lib/commerce/payments";
import { billingEvent } from "@/lib/commerce/plans";
export function POST(req: Request) {
  return receive(req, false, billingEvent);
}
