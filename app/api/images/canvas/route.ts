import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { revalidatePath } from "next/cache";
import { context } from "@/lib/context";
import { library } from "@/lib/db/images";
import { reserve } from "@/lib/db/limits";
import { canvasEnabled } from "@/lib/scanner";
import { canvasFields, renderBackground } from "@/lib/workspace-image";

export async function POST(req: Request) {
  return track("api.images.canvas.POST", async () => {
    if (!canvasEnabled()) return new Response(null, { status: 404 });
    if (
      !process.env.APP_URL ||
      req.headers.get("origin") !== process.env.APP_URL ||
      req.headers.get("content-type") !== "application/octet-stream" ||
      req.headers.has("content-encoding")
    )
      return new Response(null, { status: 403 });
    const s = await context();
    if (s.id !== req.headers.get("x-workspace"))
      return new Response(null, { status: 403 });
    const fields = canvasFields(req.headers);
    if (!fields) return new Response(null, { status: 400 });
    if (!(await reserve("image", s.id)))
      return new Response(null, { status: 429 });
    try {
      const image = await renderBackground(req, s.id, fields);
      if (!image) return new Response(null, { status: 422 });
      const saved = await library(s.userId, s.id).add(
        fields.label,
        fields.folder,
        image.pixels,
        image.id,
      );
      if (!saved) return new Response(null, { status: 409 });
      revalidatePath("/library");
      return Response.json(
        { id: image.id },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    } catch (failure) {
      reportFailure("canvas.fetch", failure);
      return new Response(null, { status: 503 });
    }
  });
}
