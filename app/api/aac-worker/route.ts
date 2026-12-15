import { track } from "@/lib/trace";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const dynamic = "force-static";

export async function GET() {
  return track("api.aac-worker.GET", async () => {
    const root = join(process.cwd(), "node_modules/@mediabunny/aac-encoder");
    const [script, mpl, lgpl] = await Promise.all([
      readFile(
        join(root, "dist/bundles/mediabunny-aac-encoder.worker.js"),
        "utf8",
      ),
      readFile(join(root, "LICENSE"), "utf8"),
      readFile(join(root, "licenses/ffmpeg/COPYING.LGPLv2.1"), "utf8"),
    ]);
    const notice = [
      "Source and build instructions: https://github.com/Vanilagy/mediabunny/tree/v1.66.7/packages/aac-encoder",
      "FFmpeg source: https://github.com/FFmpeg/FFmpeg/tree/60a2818f76dcd1fee3155b1791304af104a0fc1b",
      mpl,
      lgpl,
    ]
      .join("\n")
      .replace(/^/gm, "// ");
    return new Response(notice + "\n" + script, {
      headers: { "Content-Type": "text/javascript; charset=utf-8" },
    });
  });
}
