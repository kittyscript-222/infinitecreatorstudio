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
        const size = item.video.length,
          range = req.headers.get("range");
        const headers = new Headers({
          "Cache-Control": "private, no-store",
          "Content-Type": "video/mp4",
          "Accept-Ranges": "bytes",
          "X-Robots-Tag": "noindex",
        });
        let start = 0,
          end = size - 1;
        if (range) {
          const match = /^bytes=(\d+)-(\d*)$/.exec(range);
          if (
            !match ||
            Number(match[1]) >= size ||
            (match[2] && Number(match[2]) < Number(match[1]))
          )
            return new Response(null, {
              status: 416,
              headers: { "Content-Range": "bytes */" + size },
            });
          start = Number(match[1]);
          end = match[2] ? Math.min(end, Number(match[2])) : end;
          headers.set(
            "Content-Range",
            "bytes " + start + "-" + end + "/" + size,
          );
        }
        headers.set("Content-Length", String(end - start + 1));
        return new Response(
          req.method === "HEAD"
            ? null
            : new Uint8Array(item.video.subarray(start, end + 1)),
          { status: range ? 206 : 200, headers },
        );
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
