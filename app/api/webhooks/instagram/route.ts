import { signed, parseEvents, ingest } from "@/lib/inbound";
export function GET(req: Request) {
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
}
export async function POST(req: Request) {
  const key = process.env.META_APP_SECRET;
  if (!key || process.env.INSTAGRAM_INBOX !== "true")
    return new Response(null, { status: 503 });
  const reader = req.body?.getReader(),
    parts: Buffer[] = [];
  let size = 0;
  if (!reader) return new Response(null, { status: 400 });
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 512000) {
      await reader.cancel();
      return new Response(null, { status: 413 });
    }
    parts.push(Buffer.from(value));
  }
  const raw = Buffer.concat(parts);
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
  } catch {
    return new Response(null, { status: 503 });
  }
  return new Response(null, { status: 200 });
}
