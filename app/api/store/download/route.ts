import { track, trackSync } from "@/lib/trace";
import { download } from "@/lib/commerce/store";
export function HEAD() {
  return trackSync("api.store.download.HEAD", () => {
    return new Response(null, { status: 405 });
  });
}
export async function GET(req: Request) {
  return track("api.store.download.GET", async () => {
    const file = await download(
      new URL(req.url).searchParams.get("token") || "",
    );
    const headers = { "Cache-Control": "private, no-store" };
    return file
      ? new Response(new Uint8Array(file.bytes), {
          headers: {
            ...headers,
            "Content-Type": "application/octet-stream",
            "Content-Disposition":
              'attachment; filename="' + file.filename + '"',
          },
        })
      : new Response("This download is unavailable or has already been used.", {
          status: 410,
          headers,
        });
  });
}
