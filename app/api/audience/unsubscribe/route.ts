import { track } from "@/lib/trace";
import { readLimited } from "@/lib/body";
import { respond } from "@/lib/commerce/mail";
export async function POST(req: Request) {
  return track("api.audience.unsubscribe.POST", async () => {
    const q = new URL(req.url).searchParams;
    const body = await readLimited(req, 2048);
    if (
      !body ||
      !req.headers
        .get("content-type")
        ?.startsWith("application/x-www-form-urlencoded") ||
      new URLSearchParams(body.toString()).get("List-Unsubscribe") !==
        "One-Click"
    )
      return new Response(null, { status: 400 });
    const ok = await respond(
      "unsubscribe",
      q.get("id") || "",
      q.get("target") || "",
      q.get("code") || "",
    );
    return new Response(null, { status: ok ? 204 : 400 });
  });
}
