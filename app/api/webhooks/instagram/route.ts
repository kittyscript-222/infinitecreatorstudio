import { trackSync, track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { readLimited } from "@/lib/body";
import { signed, parseEvents, ingest } from "@/lib/inbound";
export function GET(req: Request) {
  return trackSync("api.webhooks.instagram.GET", () => {
    const q = new URL(req.url).searchParams,
      token = process.env.META_WEBHOOK_VERIFY_TOKEN,
      challenge = q.get("hub.challenge");
    if (
      !token ||
      q.get("hub.mode") !== "subscribe" ||
      q.get("hub.verify_token") !== token ||
      !challenge ||
      !/^\d{1,128}$/.test(challenge)
    )
      return new Response(null, { status: 403 });
    return new Response(challenge, {
      headers: { "Cache-Control": "no-store", "Content-Type": "text/plain" },
    });
  });
}
export async function POST(req: Request) {
  return track("api.webhooks.instagram.POST", async () => {
    const key = process.env.META_APP_SECRET?.trim();
    if (!key || process.env.INSTAGRAM_INBOX !== "true")
      return new Response(null, { status: 503 });
    if (!req.body) return new Response(null, { status: 400 });
    const raw = await readLimited(req, 512000);
    if (!raw) return new Response(null, { status: 413 });
    if (!signed(raw, req.headers.get("x-hub-signature-256") || "", key))
      return new Response(null, { status: 403 });
    let events;
    try {
      events = parseEvents(JSON.parse(raw.toString()));
    } catch {
      return new Response(null, { status: 400 });
    }
    try {
      await ingest(events);
    } catch (failure) {
      reportFailure("webhook.instagram", failure);
      return new Response(null, { status: 503 });
    }
    return new Response(null, { status: 200 });
  });
}
