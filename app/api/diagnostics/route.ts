import { track } from "@/lib/trace";
import { readLimited } from "@/lib/body";
import { logReport, validReport } from "@/lib/failures";
// Keep diagnostics independent of the database so outages cannot cascade.
// Bound memory and log volume per running instance, including anonymous clients.
const recent = new Map<string, number>();
let reset = 0,
  count = 0;
const empty = (status: number) =>
  new Response(null, { status, headers: { "Cache-Control": "no-store" } });
export async function POST(req: Request) {
  return track("api.diagnostics.POST", async () => {
    const origin = req.headers.get("origin");
    if (
      !origin ||
      origin !== process.env.APP_URL ||
      req.headers.get("sec-fetch-site") !== "same-origin"
    )
      return empty(403);
    if (req.headers.get("content-type") !== "application/json")
      return empty(415);
    const raw = await readLimited(req, 256);
    if (!raw) return empty(400);
    let report: unknown;
    try {
      report = JSON.parse(raw.toString("utf8"));
    } catch {
      return empty(400);
    }
    if (!validReport(report)) return empty(400);
    const now = Date.now();
    if (now >= reset) {
      reset = now + 60000;
      count = 0;
      recent.clear();
    }
    const key = report.operation + "." + report.category;
    if (count >= 60 || (recent.get(key) ?? 0) >= 5) return empty(429);
    count++;
    recent.set(key, (recent.get(key) ?? 0) + 1);
    logReport("browser", report);
    return empty(204);
  });
}
