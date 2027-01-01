import { readLimited } from "../../../lib/body";
import { importPublicReel } from "../../../lib/public-reel";
export const maxDuration = 45;
const usage = new Map<string, number>();
let windowStart = Date.now();
export async function POST(req: Request) {
  if (
    !process.env.APP_URL ||
    req.headers.get("origin") !== new URL(process.env.APP_URL).origin ||
    req.headers.get("x-reel-reference") !== "1"
  )
    return new Response(null, { status: 403 });
  const bytes = await readLimited(req, 2048);
  if (!bytes) return new Response(null, { status: 400 });
  if (Date.now() - windowStart > 60000) {
    usage.clear();
    windowStart = Date.now();
  }
  const key =
    req.headers.get("x-vercel-forwarded-for")?.split(",")[0] ?? "local";
  const count = usage.get(key) ?? 0;
  if (count >= 12 || usage.size >= 5000)
    return new Response(null, { status: 429 });
  usage.set(key, count + 1);
  try {
    return await importPublicReel(
      bytes.toString("utf8"),
      AbortSignal.any([req.signal, AbortSignal.timeout(40000)]),
    );
  } catch {
    return new Response(null, { status: 502 });
  }
}
