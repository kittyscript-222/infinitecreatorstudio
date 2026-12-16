// Run on a clean, anonymous browser. Only local synthetic media is used.
import { guestFlow } from "./guest-flow";
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import assert from "node:assert/strict";

async function run() {
  const origin = process.env.APP_URL;
  if (
    !origin ||
    ![
      "https://www.infinitecreatorstudio.io",
      "https://infinitecreatorstudio-staging.vercel.app",
    ].includes(origin)
  )
    throw Error("Expected a Studio domain");
  const dir = await mkdtemp("/tmp/ics-public-");
  try {
    const clip = dir + "/sample.webm";
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=red:size=180x320:rate=30",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:sample_rate=48000",
      "-t",
      "4",
      "-c:v",
      "libvpx-vp9",
      "-threads",
      "2",
      "-c:a",
      "libopus",
      clip,
    ]);
    const browser = await chromium.launch({
      executablePath: process.env.CHROME_BIN || "/usr/bin/chromium",
    });
    try {
      const context = await browser.newContext({ serviceWorkers: "block" });
      const page = await context.newPage();
      const license = await page.request.get(origin + "/licenses/opencv.txt", {
        maxRedirects: 0,
      });
      assert.equal(license.status(), 200);
      assert.equal(
        await license.text(),
        await readFile("public/licenses/opencv.txt", "utf8"),
      );
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.name));
      await context.route("**/*", (route) => {
        const r = route.request();
        return new URL(r.url()).origin === origin && r.method() === "GET"
          ? route.continue()
          : route.abort();
      });
      await page.goto(origin, { waitUntil: "networkidle" });
      await guestFlow(page, origin, clip);
      assert.deepEqual(errors, []);
      console.log(
        "Live public editor, video export and information pages passed",
      );
    } finally {
      await browser.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
run();
