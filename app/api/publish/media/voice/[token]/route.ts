import { track } from "@/lib/trace";
import { verifyNote } from "@/lib/voice-note";
import { voiceNotes } from "@/lib/db/voice-notes";
import { reportFailure } from "@/lib/failures";
import { mediaResponse } from "@/lib/media-response";
export const dynamic = "force-dynamic";
export async function GET(
  req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  return track("api.publish.voice.GET", async () => {
    try {
      const t = verifyNote((await params).token);
      if (t) {
        const bytes = await voiceNotes(t.actor, t.workspace).read(
          t.lease,
          t.id,
        );
        if (bytes) return mediaResponse(req, bytes, "audio/mpeg");
      }
    } catch (error) {
      reportFailure("automation.voice", error);
    }
    return new Response(null, { status: 404 });
  });
}
