import { mediaResponse } from "@/lib/media-response";
import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { queue } from "@/lib/db/releases";
import { enabled, verifyMedia } from "@/lib/publication";
import { slide } from "@/lib/slide";
export const dynamic = "force-dynamic";
export async function GET(
  req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  return track("api.publish.media.token.GET", async () => {
    const missing = () => new Response(null, { status: 404 });
    if (!enabled()) return missing();
    const signed = verifyMedia(
      (await params).token,
      process.env.MEDIA_SIGNING_KEY!,
    );
    if (!signed) return missing();
    try {
      const item = await queue(signed.actor, signed.workspace).media(
        signed.id,
        signed.lease,
      );
      if (!item) return missing();
      if (item.video) {
        return mediaResponse(req, item.video, "video/mp4");
      }
      const bytes = await slide(item.draft, signed.index, item.pixels);
      return new Response(new Uint8Array(bytes), {
        headers: {
          "Content-Type": "image/jpeg",
          "Cache-Control": "private, no-store",
          "X-Robots-Tag": "noindex",
        },
      });
    } catch (failure) {
      reportFailure("publishing.media", failure);
      return missing();
    }
  });
}
