import { routeArea } from "./lib/route-area";
import { customHost } from "./lib/hostname";
import { NextRequest, NextResponse } from "next/server";
export function middleware(req: NextRequest) {
  const response = route(req);
  try {
    const rejected = response.status >= 400;
    // A dispatch is not proof that rendering or the subsequent action succeeded.
    if (rejected || !req.nextUrl.pathname.startsWith("/api/")) {
      const area = routeArea(req.nextUrl.pathname);
      const method = ["GET", "HEAD", "POST"].includes(req.method)
        ? req.method
        : "other";
      const line = JSON.stringify({
        event: "studio.routing",
        area,
        method,
        outcome: rejected ? "rejected" : "dispatched",
        status: rejected ? response.status : undefined,
      });
      if (rejected) console.warn(line);
      else console.info(line);
    }
  } catch {
    /* Routing remains independent of the log sink. */
  }
  return response;
}
function route(req: NextRequest) {
  const host = req.headers.get("host"),
    base = new URL(process.env.APP_URL!),
    admin = host === process.env.ADMIN_HOST;
  if (!host) return new NextResponse(null, { status: 421 });
  const path = req.nextUrl.pathname;
  // Vercel schedules requests on the deployment hostname. Only these endpoints
  // may use it, and each route still authenticates the job's bearer token.
  const scheduled =
    (path === "/api/cron/insights" || path === "/api/cron/delivery") &&
    req.method === "GET" &&
    process.env.VERCEL_ENV === "production" &&
    host === process.env.VERCEL_URL;
  const custom = !scheduled && customHost(host);
  if (!scheduled && !custom && !admin && host !== base.host)
    return new NextResponse(null, { status: 421 });
  if (
    (!admin && path.startsWith("/ops")) ||
    (custom && (path !== "/" || !["GET", "HEAD"].includes(req.method)))
  )
    return new NextResponse(null, { status: 404 });
  const headers = custom ? new Headers({ host }) : new Headers(req.headers);
  headers.set("x-forwarded-host", host);
  headers.set(
    "x-forwarded-proto",
    custom ? "https" : base.protocol.slice(0, -1),
  );
  const nonce = btoa(crypto.randomUUID());
  const script =
    process.env.NODE_ENV === "development"
      ? "'self' 'unsafe-inline' 'unsafe-eval'"
      : `'self' 'nonce-${nonce}' 'strict-dynamic'`;
  const policy = `default-src 'self'; script-src ${script}; style-src 'self' 'unsafe-inline'; worker-src 'self'; media-src 'self' blob:; img-src 'self' data:${path === "/" && !custom && !admin ? " https://media.base44.com/images/public/6b188a29f9e96eb318ac84c9/" : ""}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https://checkout.stripe.com https://connect.stripe.com https://billing.stripe.com`;
  headers.set("Content-Security-Policy", policy);
  const target = req.nextUrl.clone();
  if (custom) {
    target.pathname = "/domain";
    target.search = "";
  } else if (
    admin &&
    !path.startsWith("/api/auth/") &&
    path !== "/login" &&
    path !== "/ops"
  )
    target.pathname = "/ops";
  const res =
    target.pathname !== path
      ? NextResponse.rewrite(target, { request: { headers } })
      : NextResponse.next({ request: { headers } });
  res.headers.set(
    "Content-Security-Policy",
    path === "/api/aac-worker" && !admin
      ? "default-src 'none'; script-src 'wasm-unsafe-eval'; frame-ancestors 'none'"
      : policy,
  );
  if (custom || !path.startsWith("/api/"))
    res.headers.set("Cache-Control", "private, no-store");
  if (base.protocol === "https:")
    res.headers.set("Strict-Transport-Security", "max-age=31536000");
  return res;
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|icon\\.svg$|favicon.ico).*)"],
};
