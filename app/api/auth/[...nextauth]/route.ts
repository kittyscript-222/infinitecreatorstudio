import { track } from "@/lib/trace";
import { handlers } from "@/lib/auth";

async function handle(req: Parameters<typeof handlers.GET>[0]) {
  return handlers[req.method === "GET" ? "GET" : "POST"](req);
}
export const GET = (req: Parameters<typeof handlers.GET>[0]) =>
  track("api.auth.nextauth.GET", () => handle(req));
export const POST = (req: Parameters<typeof handlers.POST>[0]) =>
  track("api.auth.nextauth.POST", () => handle(req));
