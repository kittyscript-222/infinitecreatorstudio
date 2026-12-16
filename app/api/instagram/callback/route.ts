import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { currentAccount, remember } from "@/lib/account";
import { ProfileLookupError } from "@/lib/instagram-assets";
import { context } from "@/lib/context";
import { BrandLimitError, social } from "@/lib/db/social";
import { MetaGrantError, exchange, seal, config } from "@/lib/instagram";
export async function GET(req: Request) {
  return track("api.instagram.callback.GET", async () => {
    const c = config();
    if (!c) return new Response(null, { status: 503 });
    const params = new URL(req.url).searchParams,
      state = params.get("state") || "",
      code = params.get("code");
    const s = await context(),
      db = social(s.userId, s.id);
    const back = (status: string) =>
      Response.redirect(
        process.env.APP_URL + "/settings/instagram?status=" + status,
        303,
      );
    if (
      s.role === "member" ||
      !/^[a-f0-9]{64}$/.test(state) ||
      !(await db.consume(state))
    )
      return back("state");
    if (!code || params.has("error")) return back("denied");
    try {
      const { token, ...data } = await exchange(c, code);
      const { handles } = await currentAccount();
      const ok = await db.connect(
        {
          ...data,
          sealed: seal(token, c.key, s.id + ":" + data.account),
        },
        handles.length,
      );
      if (ok) {
        const linked = (await db.list()).find(
          (a) => a.account === data.account,
        );
        if (linked) await remember(s.userId, s.id, linked.id);
      }
      return back(ok ? "connected" : "taken");
    } catch (e) {
      if (e instanceof BrandLimitError) return back("limit");
      reportFailure("instagram.callback", e);
      if (e instanceof ProfileLookupError) {
        console.warn("Meta profile lookup failed", e.diagnostic);
        return back("profile&reason=" + e.diagnostic);
      }
      if (e instanceof MetaGrantError) {
        // No provider messages, request URLs, authorization codes or tokens.
        console.warn(
          "Meta login rejected",
          e.status,
          e.providerCode,
          e.subcode,
        );
        return back(
          "grant&reason=" + e.status + "-" + e.providerCode + "-" + e.subcode,
        );
      }
      if (
        e instanceof Error &&
        [
          "personal",
          "exchange",
          "profile",
          "token_response",
          "multiple",
          "invalid_grant",
        ].includes(e.message)
      )
        return back(e.message);
      return back("failed");
    }
  });
}
