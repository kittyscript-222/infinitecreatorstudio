import { track } from "@/lib/trace";
import { context } from "@/lib/context";
import { library } from "@/lib/db/images";
import { z } from "zod";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return track("api.images.id.GET", async () => {
    const s = await context(),
      { id } = await params;
    const bytes = z.uuid().safeParse(id).success
      ? await library(s.userId, s.id).read(id)
      : null;
    return bytes
      ? new Response(new Uint8Array(bytes), {
          headers: {
            "Content-Type": "image/webp",
            "Cache-Control": "private, no-store",
          },
        })
      : new Response(null, { status: 404 });
  });
}
