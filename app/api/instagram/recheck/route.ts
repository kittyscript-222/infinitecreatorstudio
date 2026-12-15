import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { currentAccount } from "@/lib/account";
import { z } from "zod";
import { context } from "@/lib/context";
import { readLimited } from "@/lib/body";
import { studioForm } from "@/lib/studio-form";
import { reserve } from "@/lib/db/limits";
import { social } from "@/lib/db/social";
import { config, openToken } from "@/lib/instagram";
import { graphAccess, resolveInstagram } from "@/lib/instagram-assets";

export async function POST(req: Request) {
  return track("api.instagram.recheck.POST", async () => {
    const origin = process.env.APP_URL;
    if (!origin || !studioForm(req, origin))
      return new Response(null, { status: 403 });
    const c = config();
    if (!c?.loginConfig) return new Response(null, { status: 404 });
    const bytes = await readLimited(req, 1024);
    if (!bytes) return new Response(null, { status: 400 });
    const form = new URLSearchParams(bytes.toString());
    const s = await context();
    if (s.role === "member" || form.get("workspace") !== s.id)
      return new Response(null, { status: 403 });
    const id = z.uuid().safeParse(form.get("connection"));
    if (!id.success) return new Response(null, { status: 400 });
    const back = (status: string) =>
      Response.redirect(origin + "/settings/instagram?status=" + status, 303);
    const { active } = await currentAccount();
    if (
      (active?.id ?? "") !== form.get("selected") ||
      (active && active.id !== id.data)
    )
      return back("switched");
    if (!(await reserve("instagramCheck", s.id))) return back("check_limit");
    try {
      const ok = await social(s.userId, s.id).recheck(
        id.data,
        async (account, sealed) => {
          const saved = openToken(sealed, c.key, s.id + ":" + account);
          const result = await resolveInstagram(
            c,
            graphAccess(saved).token,
            fetch,
            "recheck",
          );
          if (
            result.account !== account ||
            result.token !== saved ||
            !result.deadline
          )
            return;
          return { handle: result.handle, expires: new Date(result.deadline) };
        },
      );
      return back(ok ? "verified" : "reconnect");
    } catch (failure) {
      reportFailure("instagram.check", failure);
      return back("reconnect");
    }
  });
}
