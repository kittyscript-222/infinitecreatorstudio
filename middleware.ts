import { NextRequest, NextResponse } from "next/server";
export function middleware(req: NextRequest) {
  const host = req.headers.get("host"),
    admin = host === process.env.ADMIN_HOST,
    base = new URL(process.env.APP_URL!);
  if (!host || (!admin && host !== base.host))
    return new NextResponse(null, { status: 421 });
  const path = req.nextUrl.pathname;
  if (!admin && path.startsWith("/ops"))
    return new NextResponse(null, { status: 404 });
  const headers = new Headers(req.headers);
  headers.set("x-forwarded-host", host);
  headers.set("x-forwarded-proto", base.protocol.slice(0, -1));
  if (
    admin &&
    !path.startsWith("/api/auth/") &&
    path != "/login" &&
    path != "/ops"
  ) {
    const target = req.nextUrl.clone();
    target.pathname = "/ops";
    return NextResponse.rewrite(target, { request: { headers } });
  }
  return NextResponse.next({ request: { headers } });
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
