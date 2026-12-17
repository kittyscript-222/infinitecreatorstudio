import { track } from "@/lib/trace";
import { storedUploadsDisabled, reelUploadLimit } from "@/lib/scanner";
import { readLimited } from "@/lib/body";
import { enabled } from "@/lib/publication";
import { queue } from "@/lib/db/releases";
import { context } from "@/lib/context";
import { z } from "zod";
export async function POST(req: Request) {
  return track("api.publish.reel.POST", async () => {
    const size = Number(req.headers.get("content-length"));
    if (
      storedUploadsDisabled() ||
      !enabled() ||
      req.headers.get("origin") !== process.env.APP_URL ||
      req.headers.get("content-type") !== "video/mp4" ||
      req.headers.get("x-confirm") !== "publish"
    )
      return new Response(null, { status: 403 });
    if (!Number.isSafeInteger(size) || size < 32 || size > reelUploadLimit())
      return new Response(null, { status: 413 });
    const data = z
      .object({
        piece: z.uuid(),
        version: z.coerce.number().int().positive(),
        workspace: z.uuid(),
        connection: z.uuid(),
        due: z.iso.datetime(),
      })
      .safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!data.success) return new Response(null, { status: 400 });
    const { workspace, piece, version, connection, due } = data.data;
    const s = await context(workspace);
    if (s.role === "member") return new Response(null, { status: 403 });
    const clip = await readLimited(req, size);
    if (!clip) return new Response(null, { status: 413 });
    const ok =
      size === clip.length &&
      (await queue(s.userId, workspace).enqueue(
        piece,
        version,
        new Date(due),
        connection,
        clip,
      ));
    return new Response(null, { status: ok ? 201 : 409 });
  });
}
