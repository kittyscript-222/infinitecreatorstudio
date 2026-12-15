import { trackSync } from "@/lib/trace";
export function GET() {
  return trackSync("api.health.live.GET", () => {
    return new Response(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  });
}
