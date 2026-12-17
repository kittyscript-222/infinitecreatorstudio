import { NextRequest } from "next/server";
import { handlers } from "@/lib/auth";
import { readLimited } from "@/lib/body";
import { track } from "@/lib/trace";

function reply(status: number) {
  return new Response(null, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(req: Request) {
  return track("api.auth.confirm.POST", async () => {
    const base = new URL(process.env.APP_URL!);
    const host = req.headers.get("host");
    const admin = host === process.env.ADMIN_HOST;
    const origin = base.protocol + "//" + host;
    if (
      !host ||
      (!admin && host !== base.host) ||
      req.headers.get("origin") !== origin ||
      req.headers.get("content-type") !== "application/octet-stream"
    )
      return reply(403);
    const token = (await readLimited(req, 32))?.toString("utf8");
    if (!token || !/^[a-f0-9]{32}$/.test(token)) return reply(400);

    // Auth.js remains responsible for expiry, atomic redemption, access and session creation.
    // Only pass the code to the in-process handler, never through a browser redirect.
    const target = origin + (admin ? "/ops" : "/overview");
    const callback = new URL("/api/auth/callback/resend", origin);
    callback.searchParams.set("token", token);
    callback.searchParams.set("callbackUrl", target);
    const result = await handlers.GET(
      new NextRequest(callback, {
        headers: { host, cookie: req.headers.get("cookie") ?? "" },
      }),
    );
    const location = result.headers.get("location");
    if (location !== target) {
      const reason =
        location && new URL(location, origin).searchParams.get("error");
      return reply(
        reason === "Verification" ? 401 : reason === "AccessDenied" ? 403 : 503,
      );
    }
    const response = reply(204);
    for (const cookie of result.headers.getSetCookie())
      response.headers.append("set-cookie", cookie);
    return response;
  });
}
