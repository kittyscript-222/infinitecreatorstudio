import { track } from "@/lib/trace";
import { handlers } from "@/lib/auth";
export const GET = (req: Parameters<typeof handlers.GET>[0]) =>
  track("api.auth.nextauth.GET", () => handlers.GET(req));
export const POST = (req: Parameters<typeof handlers.POST>[0]) =>
  track("api.auth.nextauth.POST", () => handlers.POST(req));
