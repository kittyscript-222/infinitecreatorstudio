import { track } from "@/lib/trace";
import { context } from "@/lib/context";
import { social } from "@/lib/db/social";
import { authorize, config } from "@/lib/instagram";
export async function POST(req: Request) {
  return track("api.instagram.connect.POST", async () => {
    const c = config();
    if (!c) return new Response(null, { status: 503 });
    if (req.headers.get("origin") !== process.env.APP_URL)
      return new Response(null, { status: 403 });
    const s = await context();
    if (s.role === "member" || s.id !== req.headers.get("x-workspace"))
      return new Response(null, { status: 403 });
    const state = await social(s.userId, s.id).issue();
    return Response.json(
      { url: authorize(c, state) },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}
