import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { sceneKey } from "@/lib/scene-config";
import { context } from "@/lib/context";
import { readLimited } from "@/lib/body";
import { reserve } from "@/lib/db/limits";
import { speechWords, findRetakes } from "@/lib/retakes";
export const maxDuration = 60;
export async function POST(req: Request) {
  return track("api.reels.retakes.POST", async () => {
    if (
      !process.env.APP_URL ||
      req.headers.get("origin") !== process.env.APP_URL ||
      req.headers.get("content-type") !== "application/json"
    )
      return new Response(null, { status: 403 });
    const s = await context();
    if (s.role === "member" || s.id !== req.headers.get("x-workspace"))
      return new Response(null, { status: 403 });
    const key = sceneKey();
    if (!key) return new Response(null, { status: 503 });
    const body = await readLimited(req, 32000);
    if (!body) return new Response(null, { status: 400 });
    let words: string[];
    try {
      words = speechWords.parse(JSON.parse(body.toString("utf8")));
    } catch {
      return new Response(null, { status: 400 });
    }
    if (
      !(await reserve("scene", s.id)) ||
      !(await reserve("sceneTotal", "studio"))
    )
      return new Response(null, { status: 429 });
    try {
      return Response.json(await findRetakes(words, key), {
        headers: { "Cache-Control": "private, no-store" },
      });
    } catch (failure) {
      reportFailure("reels.retakes", failure);
      return new Response(null, { status: 502 });
    }
  });
}
