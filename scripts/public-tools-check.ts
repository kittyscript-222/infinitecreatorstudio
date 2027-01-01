import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { unzipSync } from "fflate";

export async function publicToolsCheck(origin: string) {
  if (origin !== "http://127.0.0.1:3187") throw Error("Local fixtures only");
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome",
  });
  try {
    for (const width of [390, 768, 1440]) {
      const context = await browser.newContext({
        viewport: { width, height: 850 },
        hasTouch: width < 1000,
        serviceWorkers: "block",
      });
      try {
        await context.route("**/*", (r) =>
          new URL(r.request().url()).origin === origin
            ? r.continue()
            : r.abort(),
        );
        const page = await context.newPage();
        page.setDefaultTimeout(12000);
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.name));
        page.on("dialog", (dialog) => void dialog.accept());
        const button = (name: string) =>
          page.getByRole("button", { name, exact: true });
        const fits = async () =>
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth + 1,
            ),
            "Overflow at " + width,
          );
        async function download(name: string) {
          const [file] = await Promise.all([
            page.waitForEvent("download"),
            button(name).click(),
          ]);
          const path = await file.path();
          assert.ok(path);
          return readFile(path);
        }
        await page.goto(origin + "/carousel", { waitUntil: "networkidle" });
        await fits();
        await page
          .getByRole("textbox", { name: "Slide 1 text", exact: true })
          .fill("A recovered cover");
        await page
          .getByText("Draft saved in this tab.", { exact: true })
          .waitFor();
        await page.reload({ waitUntil: "networkidle" });
        await button("Restore draft").click();
        await page.getByText("Draft restored.", { exact: true }).waitFor();
        assert.equal(
          await page
            .getByRole("textbox", { name: "Slide 1 text", exact: true })
            .inputValue(),
          "A recovered cover",
        );
        await page
          .locator("summary")
          .filter({ hasText: "Carousel templates" })
          .click();
        await button("Studio mix").click();
        await fits();
        const project = JSON.parse((await download("Save project")).toString());
        assert.equal(project.project.lines[0], "A recovered cover");
        assert.equal(project.project.style.template, "Studio mix");
        const files = unzipSync(await download("Download ZIP"));
        assert.equal(
          Object.keys(files).length,
          project.project.lines.length + 1,
        );
        const cover = Buffer.from(files["slide-01.png"]);
        assert.equal(cover.readUInt32BE(16), 1080);
        assert.equal(cover.readUInt32BE(20), 1350);
        await page.goto(origin + "/prompter", { waitUntil: "networkidle" });
        await page
          .getByRole("textbox", { name: "Your script", exact: true })
          .fill("First cue.\nSecond cue.");
        await page
          .getByText("Draft saved in this tab.", { exact: true })
          .waitFor();
        await page.reload({ waitUntil: "networkidle" });
        await button("Restore draft").click();
        await button("Start rehearsal").click();
        await page.getByRole("dialog", { name: "Teleprompter" }).waitFor();
        await page.keyboard.press("Escape");
        await fits();
        assert.match(
          (await download("Download timed SRT")).toString(),
          /First cue\./,
        );
        assert.match((await download("Download WebVTT")).toString(), /^WEBVTT/);
        await button("Clear recovery").click();
        await page.reload({ waitUntil: "networkidle" });
        assert.equal(await button("Restore draft").count(), 0);
        assert.deepEqual(errors, []);
        console.log("Creator recovery & export passed at", width);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
