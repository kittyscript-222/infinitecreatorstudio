import { receive, connectEvent } from "@/lib/commerce/payments";
export function POST(req: Request) {
  return receive(req, true, connectEvent);
}
