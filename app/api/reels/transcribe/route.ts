import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { context } from "@/lib/context";
import { readLimited } from "@/lib/body";
import { reserve } from "@/lib/db/limits";
import { transcribe } from "@/lib/transcription";
export const maxDuration = 60;
export async function POST(req: Request) {
  return track("api.reels.transcribe.POST", async () => {
    if (
      !process.env.APP_URL ||
      req.headers.get("origin") !== process.env.APP_URL ||
      req.headers.get("content-type") !== "application/octet-stream"
    )
      return new Response(null, { status: 403 });
    const s = await context();
    if (s.role === "member" || s.id !== req.headers.get("x-workspace"))
      return new Response(null, { status: 403 });
    const key = process.env.OPENAI_API_KEY;
    if (!key || process.env.REEL_TRANSCRIPTION !== "true")
      return new Response(null, { status: 503 });
    const pcm = await readLimited(req, 60 * 32000);
    if (!pcm || pcm.length < 8000 || pcm.length % 2)
      return new Response(null, { status: 400 });
    if (
      !(await reserve("transcription", s.id)) ||
      !(await reserve("transcriptionTotal", "studio"))
    )
      return new Response(null, { status: 429 });
    try {
      return Response.json(await transcribe(pcm, key), {
        headers: { "Cache-Control": "private, no-store" },
      });
    } catch (failure) {
      reportFailure("reels.transcribe", failure);
      return new Response(null, { status: 502 });
    }
  });
}
