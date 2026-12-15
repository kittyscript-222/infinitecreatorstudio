import { track } from "@/lib/trace";
import { context } from "@/lib/context";
import { library } from "@/lib/db/images";
import { studioForm } from "@/lib/studio-form";
import { readLimited } from "@/lib/body";
import { z } from "zod";
import { revalidatePath } from "next/cache";
export async function POST(req: Request) {
  return track("api.images.remove.POST", async () => {
    const origin = process.env.APP_URL;
    if (!origin || !studioForm(req, origin))
      return new Response(null, { status: 403 });
    const bytes = await readLimited(req, 1024);
    if (!bytes) return new Response(null, { status: 400 });
    const form = new URLSearchParams(bytes.toString());
    const image = z.uuid().safeParse(form.get("image"));
    if (!image.success || form.get("confirm") !== "yes")
      return new Response(null, { status: 400 });
    const s = await context();
    if (s.id !== form.get("workspace"))
      return new Response(null, { status: 403 });
    await library(s.userId, s.id).remove(image.data);
    revalidatePath("/library");
    const target = new URL("/library", origin);
    const folder = form.get("folder");
    if (folder && folder.length <= 48)
      target.searchParams.set("folder", folder);
    return Response.redirect(target, 303);
  });
}
