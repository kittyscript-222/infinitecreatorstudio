import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, digest } from "../../../../lib/db/scoped";
import { z } from "zod";

const payload = z.object({
  algorithm: z.literal("HMAC-SHA256"),
  user_id: z.string().regex(/^\d{1,40}$/),
  issued_at: z.number().int().positive(),
});
const headers = { "Cache-Control": "no-store" };
export async function POST(req: Request) {
  const key = process.env.META_APP_SECRET,
    url = process.env.APP_URL;
  if (!key || !url?.startsWith("https://"))
    return new Response(null, { status: 503 });
  if (
    req.headers.get("content-type")?.split(";")[0] !==
      "application/x-www-form-urlencoded" ||
    !req.body
  )
    return new Response(null, { status: 415 });
  const reader = req.body.getReader(),
    parts: Buffer[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 16384) {
      await reader.cancel();
      return new Response(null, { status: 413 });
    }
    parts.push(Buffer.from(value));
  }
  const request =
    new URLSearchParams(Buffer.concat(parts).toString()).get(
      "signed_request",
    ) || "";
  const denied = () => new Response(null, { status: 403 });
  if (!/^[\w-]{43}\.[\w-]+$/.test(request)) return denied();
  const [sig, encoded] = request.split(".");
  const expected = createHmac("sha256", key)
    .update(encoded)
    .digest("base64url");
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected)))
    return denied();
  let data;
  try {
    data = payload.parse(
      JSON.parse(Buffer.from(encoded, "base64url").toString()),
    );
  } catch {
    return denied();
  }
  const now = Date.now() / 1000;
  if (data.issued_at > now + 300 || data.issued_at < now - 604800)
    return denied();
  const code = digest(request);
  try {
    await db.execute(
      sql`select erase_instagram(${data.user_id},to_timestamp(${data.issued_at}),${digest(code)})`,
    );
  } catch {
    return new Response(null, { status: 503 });
  }
  return Response.json(
    {
      url: url + "/api/meta/data-deletion?code=" + code,
      confirmation_code: code,
    },
    { headers },
  );
}
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code") || "";
  if (
    /^[a-f0-9]{64}$/.test(code) &&
    (
      await db.execute<{ done: boolean }>(
        sql`select deletion_complete(${digest(code)}) as done`,
      )
    ).rows[0]?.done
  )
    return new Response(
      "Request processed for matching Instagram connections, messages, synced results and publishing records. For copies in edited brand samples or drafts, contact the studio owner.",
      { headers },
    );
  return new Response("Confirmation unavailable.", { status: 404, headers });
}
