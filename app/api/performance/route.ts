import { track } from "@/lib/trace";
import { studioForm } from "@/lib/studio-form";
import { readLimited } from "@/lib/body";
import { currentAccount } from "@/lib/account";
import { randomUUID } from "node:crypto";
import { context } from "@/lib/context";
import { planning } from "@/lib/db/planning";
import { intents, platform } from "@/lib/ai/model";
import { instant } from "@/lib/calendar";
import { z } from "zod";
const count = z.coerce.number().int().min(0).max(2000000000);
const formats = ["Carousel", "Reel", "Photo", "Story"] as const;
const schema = z.object({
  title: z.string().trim().min(2).max(160),
  published: z.string(),
  zone: z.string(),
  platform: z.enum(platform),
  format: z.enum(formats),
  intent: z.enum(intents),
  reach: count.min(1),
  likes: count,
  saves: count,
  shares: count,
  comments: count,
});

export async function POST(req: Request) {
  return track("api.performance.POST", async () => {
    const origin = process.env.APP_URL;
    if (!origin || !studioForm(req, origin))
      return new Response(null, { status: 403 });
    const bytes = await readLimited(req, 4096);
    if (!bytes) return new Response(null, { status: 400 });
    const data = new URLSearchParams(bytes.toString());
    const c = await context();
    const account = (await currentAccount()).active?.id;
    const back = (query = "") =>
      Response.redirect(origin + "/performance" + query, 303);
    if (
      data.get("workspace") !== c.id ||
      data.get("account") !== (account ?? "")
    )
      return back("?invalid=changed");
    const p = schema.safeParse(Object.fromEntries(data));
    if (!p.success || (account && p.data.platform !== "Instagram"))
      return back("?invalid=1");
    const { zone, ...values } = p.data;
    let published: Date;
    try {
      published = instant(values.published, zone);
    } catch {
      return back("?invalid=1");
    }
    if (published > new Date()) return back("?invalid=1");
    await planning(c.userId, c.id).add({
      ...values,
      published,
      external: account ? "recorded:" + account + ":" + randomUUID() : null,
    });
    return back();
  });
}
