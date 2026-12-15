import { track } from "@/lib/trace";
import { receive, connectEvent } from "@/lib/commerce/payments";
export function POST(req: Request) {
  return track("api.webhooks.stripe-connect.POST", async () => {
    return receive(req, true, connectEvent);
  });
}
