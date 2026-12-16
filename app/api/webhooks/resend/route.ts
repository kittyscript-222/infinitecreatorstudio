import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { readLimited } from "@/lib/body";
import {
  mailWebhookReady,
  verifiedMailEvent,
  suppress,
} from "@/lib/mail-events";
export async function POST(req: Request) {
  return track("api.webhooks.resend.POST", async () => {
    const key = process.env.RESEND_WEBHOOK_SECRET;
    if (!key || !mailWebhookReady()) return new Response(null, { status: 503 });
    const raw = await readLimited(req, 256000);
    if (!raw) return new Response(null, { status: 413 });
    if (!verifiedMailEvent(req.headers, raw, key))
      return new Response(null, { status: 403 });
    try {
      await suppress(raw);
    } catch (failure) {
      reportFailure("webhook.resend", failure);
      return new Response(null, { status: 503 });
    }
    return new Response(null, { status: 204 });
  });
}
