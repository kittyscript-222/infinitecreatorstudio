import { track } from "@/lib/trace";
import { studioForm } from "@/lib/studio-form";
import { readLimited } from "@/lib/body";
import { currentAccount } from "@/lib/account";
import { context } from "@/lib/context";
import { editorial } from "@/lib/db/editorial";

export async function POST(req: Request) {
  return track("api.studio-search.POST", async () => {
    const headers = { "Cache-Control": "private, no-store" };
    const reject = (status: number) => new Response(null, { status, headers });
    if (!studioForm(req, process.env.APP_URL ?? "")) return reject(403);
    const raw = await readLimited(req, 2048);
    if (!raw) return reject(400);
    const form = new URLSearchParams(raw.toString());
    const term = form.get("term")?.trim();
    if (term === undefined || term.length > 120 || term.includes("\0"))
      return reject(400);
    const s = await context(),
      account = (await currentAccount()).active?.id;
    if (
      form.get("workspace") !== s.id ||
      form.get("user") !== s.userId ||
      form.get("account") !== (account ?? "")
    )
      return reject(409);
    const items = await editorial(s.userId, s.id).findWork(term, account);
    return Response.json(items, { headers });
  });
}
