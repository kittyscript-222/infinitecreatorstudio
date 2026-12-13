import type { Page } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { unzipSync } from "fflate";
import { importSrt } from "../lib/reel-subtitles";

export async function localToolsFlow(page: Page, origin: string) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  async function file(name: string) {
    const [result] = await Promise.all([
      page.waitForEvent("download"),
      button(name).click(),
    ]);
    return readFile(await result.path());
  }
  async function open(name: string, path: string) {
    await page.getByRole("link", { name, exact: true }).click();
    await page.waitForURL(origin + path);
    await page.waitForLoadState("networkidle");
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
        path + " overflow",
      );
    }
  }
  await open("Carousel Studio", "/carousel");
  await button("Start fresh").click();
  assert.ok(await button("Download ZIP").isDisabled());
  await page.getByLabel("Slide 1 text").fill("A new idea");
  await button("Next slide").click();
  await page.getByLabel("Slide 2 text").fill("An even better one");
  await button("Move earlier").click();
  await button("Atelier").click();
  await page.getByLabel("Post caption").fill("Caption fixture");
  await page.getByLabel("Choose background photo").setInputFiles({
    name: "photo.png",
    mimeType: "image/png",
    buffer: await page.locator("canvas").screenshot(),
  });
  await page.getByText("Photo added to every slide.").waitFor();
  const backup = await file("Save project");
  const data = JSON.parse(backup.toString());
  assert.deepEqual(data.project.lines, ["An even better one", "A new idea"]);
  assert.match(data.background, /^data:image\/jpeg;base64,/);
  await button("Start fresh").click();
  const chooser = page.getByLabel("Choose carousel project");
  await chooser.setInputFiles({
    name: "carousel.json",
    mimeType: "application/json",
    buffer: backup,
  });
  await page.getByText("Project opened.").waitFor();
  assert.equal(
    await page.getByLabel("Slide 1 text").inputValue(),
    "An even better one",
  );
  assert.equal(await page.getByLabel("Typeface").inputValue(), "Serif");
  const zip = unzipSync(await file("Download ZIP"));
  assert.deepEqual(Object.keys(zip).sort(), [
    "caption.txt",
    "slide-01.png",
    "slide-02.png",
  ]);
  for (const png of ["slide-01.png", "slide-02.png"]) {
    const bytes = Buffer.from(zip[png]);
    assert.equal(bytes.readUInt32BE(16), 1080);
    assert.equal(bytes.readUInt32BE(20), 1350);
  }
  assert.notDeepEqual(zip["slide-01.png"], zip["slide-02.png"]);
  assert.equal(Buffer.from(zip["caption.txt"]).toString(), "Caption fixture");
  await chooser.setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await page
    .getByRole("alert")
    .filter({ hasText: /Could not open/ })
    .waitFor();
  assert.equal(
    await page.getByLabel("Slide 1 text").inputValue(),
    "An even better one",
  );
  await page.getByText("Rehearse these slides as a video script").click();
  await button("Start rehearsal").click();
  const reader = page.getByRole("dialog", { name: "Teleprompter" });
  await reader.getByText("An even better one", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await reader.waitFor({ state: "hidden" });
  console.log(
    "Carousel editing, photo, project restore, PNG bundle and rehearsal passed",
  );

  await open("Teleprompter", "/prompter");
  const text = "The first line.\nA second line.";
  assert.ok(await button("Start rehearsal").isDisabled());
  await page.getByLabel("Your script").fill(text);
  await button("Start rehearsal").click();
  await button("Mirror off").click();
  assert.equal(await button("Mirror on").getAttribute("aria-pressed"), "true");
  await button("Next").click();
  await reader.getByText("End of script").waitFor();
  await button("Previous").click();
  await button("Play").click();
  await button("Pause").click();
  await button("Back to writing").click();
  await reader.waitFor({ state: "hidden" });
  const words = importSrt((await file("Download timed SRT")).toString(), 3);
  assert.deepEqual(
    words.map((w) => w.word),
    text.split(/\s+/),
  );
  assert.equal((await file("Save script")).toString(), text);
  await page.getByLabel("Your script").fill("");
  const picker = page.getByLabel("Choose text file");
  await picker.setInputFiles({
    name: "timing.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(text),
  });
  await page.getByText(text.length + " / 12,000 characters").waitFor();
  assert.equal(await page.getByLabel("Your script").inputValue(), text);
  await picker.setInputFiles({
    name: "long.txt",
    mimeType: "text/plain",
    buffer: Buffer.alloc(12001, 65),
  });
  await page.getByText(/Your writing is unchanged/).waitFor();
  assert.equal(await page.getByLabel("Your script").inputValue(), text);
  await button("Time my reading").click();
  await button("Start timing").click();
  await page.waitForFunction(
    () =>
      document.querySelector(".prompter .row span")?.textContent !== "0.0 s" &&
      document.querySelector(".prompter .row span")?.textContent !== "0.1 s",
  );
  await button("Next cue").click();
  await button("Finish timing").waitFor();
  await page.waitForTimeout(250);
  await button("Finish timing").click();
  await page.getByText("Using your reading times").waitFor();
  const marked = importSrt((await file("Download WebVTT")).toString(), 60);
  assert.deepEqual(
    marked,
    importSrt((await file("Download timed SRT")).toString(), 60),
  );
  assert.deepEqual(
    marked.map((w) => w.word),
    text.split(/\s+/),
  );
  await button("Time my reading").click();
  await button("Start timing").click();
  await page.keyboard.press("Escape");
  await reader.waitFor({ state: "hidden" });
  assert.deepEqual(
    importSrt((await file("Download timed SRT")).toString(), 60),
    marked,
  );
  await button("Reset to pace").click();
  assert.deepEqual(
    importSrt((await file("Download timed SRT")).toString(), 3),
    words,
  );
  console.log(
    "Script reopen, timed reading, cancellation and SRT/WebVTT round trips passed",
  );
}
