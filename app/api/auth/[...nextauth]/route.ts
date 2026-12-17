import { track } from "@/lib/trace";
import { handlers } from "@/lib/auth";

async function handle(req: Parameters<typeof handlers.GET>[0]) {
  // Keep previously issued Auth.js links working. New codes must go through
  // the same-origin confirmation POST, never a public callback URL.
  const { pathname, searchParams } = req.nextUrl;
  if (
    /\/callback\/+resend\/*$/.test(pathname) &&
    (req.method !== "GET" ||
      !searchParams.get("email") ||
      searchParams.getAll("token").length !== 1 ||
      !/^[a-f0-9]{64}$/.test(searchParams.get("token") ?? ""))
  ) {
    return new Response(null, {
      status: 303,
      headers: {
        Location: "/login?error=Verification",
        "Cache-Control": "no-store",
      },
    });
  }
  return handlers[req.method === "GET" ? "GET" : "POST"](req);
}
export const GET = (req: Parameters<typeof handlers.GET>[0]) =>
  track("api.auth.nextauth.GET", () => handle(req));
export const POST = (req: Parameters<typeof handlers.POST>[0]) =>
  track("api.auth.nextauth.POST", () => handle(req));
