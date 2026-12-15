import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { sceneKey } from "@/lib/scene-config";
import { context } from "@/lib/context";
import { readLimited } from "@/lib/body";
import { reserve } from "@/lib/db/limits";
import { parseMoments, rankMoments, momentLimit } from "@/lib/moment-provider";
export const maxDuration = 60;
export async function POST(req: Request) {
  return track("api.reels.moments.POST", async () => {
    if (
      !process.env.APP_URL ||
      req.headers.get("origin") !== process.env.APP_URL ||
      req.headers.get("content-type") !== "application/octet-stream"
    )
      return new Response(null, { status: 403 });
    const s = await context();
    if (s.role === "member" || s.id !== req.headers.get("x-workspace"))
      return new Response(null, { status: 403 });
    const key = sceneKey();
    if (!key) return new Response(null, { status: 503 });
    const sheet = parseMoments(await readLimited(req, momentLimit));
    if (!sheet) return new Response(null, { status: 400 });
    if (
      !(await reserve("scene", s.id)) ||
      !(await reserve("sceneTotal", "studio"))
    )
      return new Response(null, { status: 429 });
    try {
      return Response.json(await rankMoments(sheet, key), {
        headers: { "Cache-Control": "private, no-store" },
      });
    } catch (failure) {
      reportFailure("reels.moments", failure);
      return new Response(null, { status: 502 });
    }
  });
}
