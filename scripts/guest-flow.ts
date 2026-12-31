import { localToolsFlow } from "./local-tools-flow";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import type { Page } from "playwright-core";

// Inject faults only into the local synthetic browser, then restore native
// workers and render for real with the very same unsaved edit.
async function renderRecovery(page: Page) {
  const render = page.getByRole("button", { name: "Render HD", exact: true });
  await page.evaluate(`{
    const nativeWorker = window.Worker;
    const nativeTimer = window.setTimeout;
    window.terminated = 0;
    window.fault = "stall";
    window.Worker = class {
      postMessage() {
        if (window.fault === "clone") throw new DOMException("Clone failed");
      }
      terminate() { window.terminated++; }
    };
    window.setTimeout = (fn, ms, ...args) =>
      nativeTimer(fn, ms === 120000 && window.fault === "timeout" ? 1 : ms, ...args);
    window.restoreRenderer = () => { window.Worker = nativeWorker; window.setTimeout = nativeTimer; };
  }`);
  try {
    await render.click();
    await page.getByRole("button", { name: /Cancel hd/ }).click();
    await page.getByText("Canceled. Your edit is unchanged.").waitFor();
    await page.evaluate('window.fault = "clone"');
    await render.click();
    await page.getByText(/could not start the render/).waitFor();
    await page.evaluate('window.fault = "timeout"');
    await render.click();
    await page
      .getByText(/Rendering stopped responding/)
      .waitFor({ timeout: 5000 });
    assert.equal(await page.evaluate("window.terminated"), 3);
  } finally {
    await page.evaluate("window.restoreRenderer()");
  }
  console.log("Canceled, failed and stalled renders released their workers");
}

async function twoTabs(page: Page, origin: string) {
  const other = await page.context().newPage();
  const save = "Save on device";
  const open = "Open saved cut";
  const brief = "Editing brief (optional)";
  async function confirm(tab: Page, button: string, question: RegExp) {
    tab.once("dialog", async (dialog) => {
      assert.match(dialog.message(), question);
      await dialog.accept();
    });
    await tab.getByRole("button", { name: button, exact: true }).click();
  }
  try {
    await other.goto(origin + "/editor", { waitUntil: "networkidle" });
    await other.getByRole("button", { name: "Advanced editing" }).click();
    await other.getByRole("button", { name: open }).click();
    await other.getByText("Opened the device copy").waitFor();
    for (const action of [save, "Delete local copy"]) {
      const label = "Newer edit before " + action;
      await page.getByLabel(brief).fill(label);
      await confirm(page, save, /Replace the saved copy/);
      await other.getByText(/device copy changed in another tab/).waitFor();
      await confirm(other, action, /(?:Replace|Delete) the saved copy/);
      await other
        .getByRole("alert")
        .filter({ hasText: /saved copy changed/ })
        .waitFor();
      assert.notEqual(await other.getByLabel(brief).inputValue(), label);
      await confirm(other, open, /Replace the open edit/);
      await other.getByText("Opened the device copy").waitFor();
      assert.equal(await other.getByLabel(brief).inputValue(), label);
    }
    console.log(
      "Conflicting saves and deletes in two tabs preserved the latest edit",
    );
  } finally {
    await other.close();
  }
}

export async function guestFlow(page: Page, origin: string, clip: string) {
  const title = await page.title();
  assert.match(title, /AI Content Management/);
  assert.equal(
    await page.locator('meta[property="og:title"]').getAttribute("content"),
    title,
  );
  assert.equal(
    await page.locator('meta[name="twitter:card"]').getAttribute("content"),
    "summary_large_image",
  );
  const share = await page
    .locator('meta[property="og:image"]')
    .getAttribute("content");
  assert.ok(share);
  const imageUrl = new URL(share);
  assert.equal(imageUrl.origin, "https://www.infinitecreatorstudio.io");
  assert.deepEqual(
    await page.evaluate(async (src) => {
      const i = new Image();
      i.src = src;
      await i.decode();
      return [i.naturalWidth, i.naturalHeight];
    }, imageUrl.pathname),
    [1200, 630],
  );
  await page.getByRole("link", { name: "Edit a video", exact: true }).click();
  await page.waitForURL(origin + "/editor");
  await page.waitForLoadState("networkidle");
  assert.equal(
    await page.getByText("Edit with Claude", { exact: true }).count(),
    0,
  );
  const sent: string[] = [];
  const watch = (request: import("playwright-core").Request) => {
    if (request.method() !== "GET" || request.url().includes("/api/reels/"))
      sent.push(request.method());
  };
  page.context().on("request", watch);
  await page.getByRole("button", { name: "Advanced editing" }).click();
  await page.getByLabel("Select footage").setInputFiles(clip);
  await page
    .getByText(/Single take in recording order/)
    .waitFor({ timeout: 12000 });
  assert.equal(await page.getByLabel(/Natural edit ·/).isChecked(), true);
  assert.equal(
    await page.getByLabel("Highlight words as they play").isChecked(),
    false,
  );
  await page
    .getByText("Speech captions & filler removal", { exact: true })
    .click();
  await page.locator('input[accept=".srt,.vtt"]').setInputFiles({
    name: "guest.srt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "1\n00:00:00,100 --> 00:00:03,500\nHello world hello world",
    ),
  });
  await page.getByText("Find repeated phrases", { exact: true }).click();
  await page.getByText("Apply suggested cuts", { exact: true }).click();
  assert.deepEqual(await page.locator(".transcript del").allInnerTexts(), [
    "Hello",
    "world",
  ]);
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
  }
  if (new URL(origin).hostname === "127.0.0.1") await renderRecovery(page);
  const [downloaded] = await Promise.all([
    page.waitForEvent("download", { timeout: 90000 }),
    page.getByRole("button", { name: "Render HD", exact: true }).click(),
  ]);
  const [again] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download again" }).click(),
  ]);
  assert.equal(again.suggestedFilename(), "reel.webm");
  assert.deepEqual(
    await readFile(await again.path()),
    await readFile(await downloaded.path()),
  );
  const streams = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type,width,height",
      "-of",
      "json",
      await downloaded.path(),
    ]).toString(),
  ).streams;
  assert.ok(
    streams.some(
      (s: { width: number; height: number }) =>
        s.width === 1080 && s.height === 1920,
    ),
  );
  assert.ok(
    streams.some((s: { codec_type: string }) => s.codec_type === "audio"),
  );
  if (new URL(origin).hostname === "127.0.0.1") {
    await page.getByText("Edit check", { exact: true }).waitFor();
    await page.getByText("Design a cover", { exact: true }).click();
    await page.getByLabel("Cover headline").fill("Behind the camera");
    await page
      .getByRole("combobox", { name: "Placement", exact: true })
      .selectOption("bottom");
    const [cover] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Save PNG", exact: true }).click(),
    ]);
    const png = await readFile(await cover.path());
    assert.equal(cover.suggestedFilename(), "reel-cover.png");
    assert.deepEqual(
      [png.readUInt32BE(16), png.readUInt32BE(20)],
      [1080, 1920],
    );
    await page.getByText("Review notes", { exact: true }).click();
    await page.getByLabel("Note for this frame").fill("Keep the opening shot");
    await page.getByRole("button", { name: "Add at playhead" }).click();
    const [notes] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download notes" }).click(),
    ]);
    assert.match(
      await readFile(await notes.path(), "utf8"),
      /0:00.0  Keep the opening shot/,
    );
    await page.setViewportSize({ width: 320, height: 850 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      320,
    );
    await page.setViewportSize({ width: 1280, height: 850 });
    console.log(
      "Verified local cover, timestamp notes and small-screen review",
    );
  }
  page.once("dialog", async (dialog) => {
    assert.match(dialog.message(), /guest copy/);
    await dialog.accept();
  });
  await page
    .getByRole("button", { name: "Save on device", exact: true })
    .click();
  await page.getByText("Device copy saved").waitFor();
  await twoTabs(page, origin);
  await localToolsFlow(page, origin);
  // Run the long-video path under the same no-upload assertion.
  const galleryPage = await page.context().newPage();
  try {
    await galleryPage.addInitScript(
      `Object.defineProperty(window,"showDirectoryPicker",{value:async()=>navigator.storage.getDirectory()})`,
    );
    await galleryPage.goto(origin + "/editor", { waitUntil: "networkidle" });
    const multiBatch = new URL(origin).hostname === "127.0.0.1";
    const footage = execFileSync(
      "ffmpeg",
      [
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=blue:size=160x90:rate=5",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440",
        "-t",
        multiBatch ? "270" : "62",
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        "-movflags",
        "frag_keyframe+empty_moov",
        "-f",
        "mp4",
        "pipe:1",
      ],
      { maxBuffer: 4 * 1024 * 1024 },
    );
    await galleryPage.getByRole("button", { name: "Advanced editing" }).click();
    await galleryPage.getByLabel("Select footage").setInputFiles({
      name: "talk.mp4",
      mimeType: "video/mp4",
      buffer: footage,
    });
    const gallery = galleryPage.getByRole("region", { name: "Reel picks" });
    const findClips = galleryPage.getByRole("button", {
      name: "Find clips in this recording",
    });
    await findClips.waitFor({ timeout: 30000 });
    if (await gallery.count())
      throw Error("Reel picks started before being requested");
    await findClips.click();
    await gallery.locator("video").nth(1).waitFor({ timeout: 120000 });
    if (multiBatch) {
      await gallery
        .getByRole("button", { name: "Next picks" })
        .click({ timeout: 120000 });
      await gallery.getByText(/Picks 6–9 of 9/).waitFor();
      assert.equal(await gallery.locator("article").count(), 4);
      await gallery.getByRole("button", { name: "Previous picks" }).click();
      await gallery.getByText(/Picks 1–5 of 9/).waitFor();
    }
    assert.equal(await gallery.locator("article").count(), multiBatch ? 5 : 2);
    await gallery.getByLabel("Include in batch").last().uncheck();
    await gallery
      .getByText(multiBatch ? "Render 4 in HD" : "Render 1 in HD")
      .waitFor();
    const pick = gallery.locator("article").first();
    await pick.getByText("Trim & review").click();
    await pick.getByLabel("Start within pick").fill("5");
    await pick.getByLabel("End within pick").fill("14");
    await pick.getByText(/9.0s before cleanup/).waitFor();
    await pick.getByText("Apply & preview").click();
    await pick.getByText(/Custom trim/).waitFor({ timeout: 60000 });
    await galleryPage.waitForFunction(() => {
      const v = document.querySelector<HTMLVideoElement>(
        'video[aria-label="Reel 1"]',
      );
      return v && Math.abs(v.duration - 9) < 0.2;
    });
    if (multiBatch) {
      await gallery.getByText("Save all included picks (8)").waitFor();
      for (let i = 1; i < 4; i++)
        await gallery.getByLabel("Include in batch").nth(i).uncheck();
    }
    await gallery.getByText("Save this batch (1)").click();
    await gallery.getByText(/Saved 1 HD reel and/).waitFor({ timeout: 120000 });
    if (multiBatch) {
      const [sheet] = await Promise.all([
        galleryPage.waitForEvent("download"),
        gallery.getByRole("button", { name: "Download batch checks" }).click(),
      ]);
      assert.match(
        await readFile(await sheet.path(), "utf8"),
        /Reel 01[\s\S]+Edited length 9.0s/,
      );
    }
    const dimensions = await galleryPage.evaluate(`(async()=>{
      const parent=await navigator.storage.getDirectory();
      for await(const [name,folder] of parent.entries()){
        if(!name.startsWith("Studio reels "))continue;
        for await(const [filename,entry] of folder.entries()){
          if(!filename.endsWith(".mp4"))continue;
          const video=document.createElement("video");
          const loaded=new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=reject});
          video.src=URL.createObjectURL(await entry.getFile());
          await loaded;
          return [video.videoWidth,video.videoHeight,Math.round(video.duration)];
        }
      }
    })()`);
    assert.deepEqual(dimensions, [1080, 1920, 9]);
    galleryPage.once("dialog", (dialog) => dialog.accept());
    await gallery.getByText("Edit clip", { exact: true }).first().click();
    await galleryPage
      .getByText(/Reel pick ·/)
      .first()
      .waitFor();
  } finally {
    await galleryPage.close();
  }
  page.context().off("request", watch);
  assert.deepEqual(sent, []);
  console.log(
    "Public editor rendered a local HD video with no media submissions",
  );
  for (const path of ["/terms", "/disclaimer", "/privacy", "/data-deletion"]) {
    const result = await page.goto(origin + path, {
      waitUntil: "networkidle",
    });
    assert.equal(result?.status(), 200);
    assert.equal(new URL(page.url()).pathname, path);
    assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1);
  }
}
