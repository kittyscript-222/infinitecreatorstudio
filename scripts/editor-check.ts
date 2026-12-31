import { emailFlow } from "./email-flow";
import { agencyFlow } from "./agency-flow";
import { plannerFlow } from "./planner-flow";
import { homeFlow } from "./home-flow";
import { customerFlow } from "./customer-flow";
import { creationFlow } from "./creation-flow";
import { voiceFlow } from "./voice-flow";
import { designFlow } from "./design-flow";
import { radarFlow } from "./radar-flow";
import { helpFlow } from "./help-flow";
import { weekFlow } from "./week-flow";
import { accountFlow } from "./account-flow";
import { social } from "../lib/db/social";
import { hostedDraftFlow } from "./hosted-draft-flow";
import { guestFlow } from "./guest-flow";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { mkdtemp, rm, symlink, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { Client } from "pg";
import { adapter } from "../lib/auth/adapter";
import { pool, provision } from "../lib/db/scoped";
import { localBenchmark } from "./local-benchmark";

const signupEmail = randomUUID() + "@example.test";
const stress = process.env.EDITOR_STRESS === "1";
const port = stress ? "3193" : "3192";
const host = "127.0.0.1:" + port,
  origin = "http://" + host;
// The edited fixture retains only the red take. Its caption is visible
// at 0.5 seconds and gone at 1.5 seconds. Sample both frames and the tone.
function verifyMedia(file: string, fit: boolean) {
  const decode = (...options: string[]) =>
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-threads",
      "2",
      "-i",
      file,
      ...options,
      "pipe:1",
    ]);
  const frames = decode(
    "-vf",
    "fps=1,scale=96:96",
    "-pix_fmt",
    "rgb24",
    "-f",
    "rawvideo",
  );
  const size = 96 * 96 * 3;
  assert.equal(frames.length, 2 * size);
  const center = size + (48 * 96 + 48) * 3;
  assert.ok(
    frames[center] > 150 && frames[center + 2] < 80,
    "Expected red footage",
  );
  assert.ok(
    fit ? frames[size] < 60 : frames[size] > 150,
    "Unexpected framing at left edge",
  );
  let changed = 0;
  for (let i = 0; i < size; i += 3) {
    if (
      Math.abs(frames[i] - frames[size + i]) > 35 ||
      Math.abs(frames[i + 1] - frames[size + i + 1]) > 35
    )
      changed++;
  }
  assert.ok(changed > 10, "Missing caption overlay");
  const samples = decode("-vn", "-ac", "1", "-ar", "8000", "-f", "s16le");
  let crossings = 0;
  for (let i = 2; i < samples.length; i += 2) {
    if (samples.readInt16LE(i - 2) <= 0 && samples.readInt16LE(i) > 0)
      crossings++;
  }
  assert.ok(
    Math.abs(crossings - 880) < 50,
    "Expected two seconds of 440 Hz audio, got " + crossings + " cycles",
  );
}

async function edit(
  dir: string,
  token: string,
  denied: string,
  checkEmail: (browser: import("playwright-core").Browser) => Promise<void>,
  partial: () => Promise<void>,
  largeCalendar: (page: import("playwright-core").Page) => Promise<void>,
) {
  const files = ["red", "blue"].map((color) => {
    if (stress && color === "red") {
      const path = resolve(dir, "motion.mp4");
      execFileSync("ffmpeg", [
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=1080x1920:rate=30",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440:sample_rate=48000",
        "-t",
        "61",
        "-c:v",
        "libx264",
        "-threads",
        "2",
        "-preset",
        "ultrafast",
        "-crf",
        "21",
        "-c:a",
        "aac",
        path,
      ]);
      return path;
    }
    const path = resolve(dir, color + ".webm");
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=" + color + ":size=180x320:rate=30",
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
      path,
    ]);
    return path;
  });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || "/usr/bin/chromium",
  });
  try {
    if (process.argv.includes("--email-only")) return await checkEmail(browser);
    if (!stress && !process.argv.some((arg) => arg.endsWith("-only")))
      await checkEmail(browser);
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.name));
    // Forbid off-origin requests, including calls to third-party services.
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    if (process.argv.includes("--guest-only")) {
      await page.goto(origin, { waitUntil: "networkidle" });
      return await guestFlow(page, origin, files[0]);
    }
    if (
      process.argv.includes("--agency-only") ||
      process.argv.includes("--planner-only") ||
      process.argv.includes("--home-only") ||
      process.argv.includes("--customer-only") ||
      process.argv.includes("--voice-only") ||
      process.argv.includes("--creator-only") ||
      process.argv.includes("--design-only") ||
      process.argv.includes("--week-only") ||
      process.argv.includes("--radar-only")
    ) {
      await context.addCookies([
        { name: "authjs.session-token", value: token, url: origin },
      ]);
      if (
        process.argv.includes("--planner-only") ||
        process.argv.includes("--agency-only")
      )
        return await largeCalendar(page);
      if (process.argv.includes("--customer-only")) {
        await customerFlow(context, origin, partial);
        await homeFlow(context, origin, files);
        return await largeCalendar(page);
      }
      if (process.argv.includes("--home-only"))
        return await homeFlow(context, origin, files);
      if (process.argv.includes("--creator-only"))
        return await creationFlow(context, origin, files);
      if (process.argv.includes("--voice-only"))
        return await voiceFlow(context, origin);
      if (process.argv.includes("--design-only"))
        return await designFlow(context, origin);
      if (process.argv.includes("--radar-only"))
        return await radarFlow(context, origin);
      await helpFlow(context, origin);
      await weekFlow(context, origin);
      await radarFlow(context, origin);
      return;
    }
    if (!stress) {
      await page.goto(origin, { waitUntil: "networkidle" });
      for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 850 });
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth),
          width,
        );
        const setup = page
          .locator("figure")
          .filter({ hasText: "The problem, in their words" });
        assert.deepEqual(
          await setup.evaluate((el) => {
            const css = getComputedStyle(el);
            return [css.backgroundColor, css.backgroundImage];
          }),
          ["rgb(255, 255, 255)", "none"],
        );
      }
      await page
        .getByRole("button", { name: "Reel Studio", exact: true })
        .click();
      await page
        .getByText("Your footage, already cut", { exact: true })
        .waitFor();
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await page.getByText("Good morning, Nadia", { exact: true }).waitFor();
      await page.getByLabel("Next stage").click();
      await page.getByLabel("Previous stage").click();
      await page.getByLabel("Email", { exact: true }).fill(signupEmail);
      await page.getByText("Save my spot", { exact: true }).click();
      await page.getByText(/You’re on the waitlist/).waitFor();
      console.log(
        "Homepage layout, setup colors, interactive demo and waitlist passed",
      );
      await guestFlow(page, origin, files[0]);
      await page.getByLabel("Email address").fill(signupEmail);
      await page.getByLabel("Request type").selectOption("waitlist");
      await page.getByRole("button", { name: "Submit request" }).click();
      await page.getByText(/Request received for manual review/).waitFor();
      console.log("Public information links and privacy request passed");
    }
    const login = async (value: string) => {
      await page
        .context()
        .addCookies([{ name: "authjs.session-token", value, url: origin }]);
      await page.goto(origin + "/reels", { waitUntil: "networkidle" });
    };
    await login(denied);
    assert.equal(new URL(page.url()).pathname, "/login");
    await login(token);
    if (!stress) {
      await helpFlow(context, origin);
      await accountFlow(context, origin);
      await hostedDraftFlow(context, origin);
      await weekFlow(context, origin);
      await radarFlow(context, origin);
      await designFlow(context, origin);
      await voiceFlow(context, origin);
      await creationFlow(context, origin, files);
    }
    assert.equal(
      await page
        .getByRole("button", { name: "Open saved cut", exact: true })
        .count(),
      0,
    );
    const click = (name: string) =>
      page.getByRole("button", { name, exact: true }).click();
    // A browser with stalled AI discovery must still produce an offline cut.
    await page.evaluate(`Object.defineProperty(window, "LanguageModel", {
          configurable: true,
          value: { availability: () => new Promise(() => {}) },
        }); true`);
    await page.getByRole("button", { name: "Advanced editing" }).click();
    const brief = page.getByLabel("Editing brief (optional)");
    let sceneRequests = 0;
    await page.route(origin + "/api/reels/scenes", async (route) => {
      sceneRequests++;
      if (sceneRequests === 1) return route.fulfill({ status: 429 });
      const body = route.request().postDataBuffer()!;
      const length = body.readUInt32LE();
      const lines = JSON.parse(body.toString("utf8", 4, 4 + length));
      assert.equal(lines.length, 5);
      assert.match(lines[0], /Focus on red and blue/);
      assert.equal(body.length, 4 + length + files.length * 480 * 144 * 4);
      await route.fulfill({
        json: [3, 0, 4, 1, 5].map((frame) => ({
          frame,
          subject: 35,
          look: "bright",
          transition: "cut",
        })),
      });
    });
    await brief.fill("Focus on red and blue");
    await page.getByLabel("Select footage").setInputFiles(files);

    const summary = page
      .locator(".quick-cut strong")
      .filter({ hasText: /shots/ });
    await summary.waitFor({ timeout: 8000 }).catch(async (error) => {
      console.log((await page.locator(".quick-cut").innerText()).slice(0, 850));
      throw error;
    });
    async function download(name: string) {
      const [file] = await Promise.all([
        Promise.race([
          page.waitForEvent("download", { timeout: stress ? 900000 : 120000 }),
          page
            .getByRole("alert")
            .filter({ hasText: /./ })
            .first()
            .waitFor({ timeout: stress ? 900000 : 120000 })
            .then(async () => {
              throw Error(
                (await page.getByRole("alert").allInnerTexts()).join(" "),
              );
            }),
        ]),
        click(name),
      ]);
      return file.path();
    }
    async function renderToDisk(name: string, filename: string) {
      // Only replace the native picker. Chromium writes to a real isolated
      // file, without opening an OS dialog or accessing personal files.
      await page.evaluate(`Object.defineProperty(window, "showSaveFilePicker", {
        configurable:true,
        value:async ({suggestedName}) => {
          const dir=await navigator.storage.getDirectory();
          return dir.getFileHandle(suggestedName,{create:true});
        }
      }); true`);
      const toggle = page.getByLabel("Save directly to disk");
      await toggle.check();
      if (!stress) {
        // Cancel an actual render while an existing destination is open.
        await page.evaluate(async (name) => {
          const dir = await navigator.storage.getDirectory();
          const file = await dir.getFileHandle(name, { create: true });
          const stream = await file.createWritable();
          await stream.write("previous export");
          await stream.close();
        }, filename);
        await page.setViewportSize({ width: 360, height: 800 });
        await click(name);
        const progress = page.getByRole("progressbar", {
          name: "Render progress",
        });
        await page.waitForFunction(
          () =>
            Number(
              document
                .querySelector(".render-progress progress")
                ?.getAttribute("value"),
            ) > 0,
        );
        assert.ok(await progress.isVisible());
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        );
        await page.getByRole("button", { name: /Cancel hd/ }).click();
        await page.getByText("Canceled. Your edit is unchanged.").waitFor();
        assert.equal(
          await page.evaluate(async (name) => {
            const dir = await navigator.storage.getDirectory();
            const file = await dir.getFileHandle(name);
            return (await file.getFile()).text();
          }, filename),
          "previous export",
        );
        await page.setViewportSize({ width: 1280, height: 850 });
      }
      await click(name);
      await Promise.race([
        page
          .getByText("Saved " + filename + " to disk.", { exact: true })
          .waitFor({ timeout: stress ? 900000 : 120000 }),
        page
          .getByRole("alert")
          .filter({ hasText: /./ })
          .first()
          .waitFor({ timeout: stress ? 900000 : 120000 })
          .then(async () => {
            throw Error(
              (await page.getByRole("alert").allInnerTexts()).join(" "),
            );
          }),
      ]);
      const [file] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("link", { name: "Download again" }).click(),
      ]);
      await toggle.uncheck();
      return file.path();
    }
    if (stress) {
      await click("Use file order");
      await page.getByLabel("Export MP4").check();
      await page
        .getByRole("combobox", { name: "Look" })
        .selectOption("natural");
      console.log("Rendering one minute of portrait 4K MP4");
      const start = Date.now();
      const file = await renderToDisk("Render 4K", "reel.mp4");
      const bytes = (await stat(file)).size;
      console.log(
        "Source bytes",
        (await stat(files[0])).size,
        "export bytes",
        bytes,
      );
      assert.ok(bytes > 4 * 1024 * 1024, "Expected multiple disk writes");
      execFileSync("ffmpeg", [
        "-v",
        "error",
        "-xerror",
        "-i",
        file,
        "-threads",
        "2",
        "-f",
        "null",
        "-",
      ]);
      const report = JSON.parse(
        execFileSync(
          "ffprobe",
          [
            "-v",
            "error",
            "-show_entries",
            "stream=codec_name,width,height,nb_frames,duration",
            "-of",
            "json",
            file,
          ],
          { encoding: "utf8" },
        ),
      );
      for (const codec of ["h264", "aac"]) {
        const stream = report.streams.find(
          (s: { codec_name: string }) => s.codec_name === codec,
        );
        assert.ok(
          stream && Math.abs(Number(stream.duration) - 60) < 0.1,
          codec + " duration",
        );
        if (codec === "h264") {
          assert.equal(stream.width, 2160);
          assert.equal(stream.height, 3840);
          assert.equal(Number(stream.nb_frames), 1800);
        }
      }
      assert.deepEqual(errors, []);
      console.log(
        "Verified 60s MP4 with 1800 portrait 4K frames and AAC in",
        Math.round((Date.now() - start) / 1000),
        "seconds",
      );
      return;
    }
    const actual = Number(
      (await summary.innerText()).split("·")[1].trim().slice(0, -1),
    );
    // The WebM audio track may include a few milliseconds of encoder delay.
    assert.ok(
      Math.abs(actual - 8) < 0.1,
      "Unexpected montage length " + actual,
    );
    assert.equal(sceneRequests, 0);
    await page.getByText("Edit with Claude", { exact: true }).click();
    const strip = page.locator(".cut-strip button");
    const order = () =>
      strip.evaluateAll((items) =>
        items.map((item) => [item.getAttribute("title"), item.textContent]),
      );
    await click("Use file order");
    const original = await order();
    const requestCut = async () => {
      page.once("dialog", async (dialog) => {
        assert.match(dialog.message(), /Rebuild the cut/);
        await dialog.accept();
      });
      await click("Send frames to Claude");
    };
    await requestCut();
    await page.getByText(/hourly limit/).waitFor({ timeout: 8000 });
    assert.deepEqual(await order(), original);
    await requestCut();
    await page.getByText(/Claude matched scenes/).waitFor({ timeout: 8000 });
    const proposed = await order();
    assert.equal(proposed[0][0], "blue.webm");
    await click("Undo cut");
    assert.deepEqual(await order(), original);
    await click("Redo cut");
    assert.deepEqual(await order(), proposed);
    assert.equal(sceneRequests, 2);
    const sample = await renderToDisk(
      "Render HD",
      (await page.getByLabel("Export MP4").isChecked())
        ? "reel.mp4"
        : "reel.webm",
    );
    const pixel = execFileSync("ffmpeg", [
      "-v",
      "error",
      "-ss",
      "0.2",
      "-i",
      sample,
      "-frames:v",
      "1",
      "-vf",
      "scale=1:1",
      "-pix_fmt",
      "rgb24",
      "-f",
      "rawvideo",
      "pipe:1",
    ]);
    assert.ok(
      pixel[2] > pixel[0] + 70,
      "Expected the selected blue opening in the actual export",
    );
    console.log(
      "Simulated Claude rate limit, retry, undo, redo and rendered opening passed",
    );
    await click("Use file order");
    const cards = page.locator(".cut-strip button");
    assert.equal(await cards.count(), 2);
    await page
      .getByText("Speech captions & filler removal", { exact: true })
      .click();
    let audioRequests = 0;
    await page.route(origin + "/api/reels/transcribe", (route) => {
      audioRequests++;
      return route.abort();
    });
    await page.evaluate(`Object.defineProperty(window,"LanguageModel",{configurable:true,value:{
 availability:async opts=>opts.expectedInputs.some(x=>x.type==="audio")?"available":"unavailable",
 create:async()=>({prompt:async messages=>{
 const track=messages[0].content[1].value;
 if(!(track instanceof AudioBuffer)||track.sampleRate!==16000||!track.length) throw Error();
 return JSON.stringify({transcript:"Red red blue"});
 },destroy:()=>{}})
 }});true`);
    await click("Auto-caption on this device");
    await page
      .getByText(/Timed 3 words on this device/)
      .waitFor({ timeout: 15000 });
    assert.equal(audioRequests, 0);
    await page.route(origin + "/api/reels/retakes", async (route) => {
      assert.deepEqual(route.request().postDataJSON(), ["Red", "red", "blue"]);
      await route.fulfill({
        json: [{ first: 0, last: 0, reason: "false start" }],
      });
    });
    await click("Review retakes with Claude");
    const applyCuts = page.getByRole("button", {
      name: "Apply suggested cuts",
    });
    await applyCuts.waitFor({ timeout: 6000 });
    const include = page.getByLabel("Include suggestion at word 1");
    await include.uncheck();
    assert.equal(await applyCuts.isDisabled(), true);
    await include.check();
    await click("Apply suggested cuts");
    assert.deepEqual(await page.locator(".transcript del").allInnerTexts(), [
      "Red",
    ]);
    await page.getByText("Find and replace captions", { exact: true }).click();
    await page.getByLabel("Find word", { exact: true }).fill("red");
    await page.getByLabel("Replace with", { exact: true }).fill("Scarlet");
    await click("Next match");
    await page.getByText("Match 2 of 2", { exact: true }).waitFor();
    await click("Replace all");
    assert.deepEqual(await page.locator(".transcript button").allInnerTexts(), [
      "Scarlet",
      "Scarlet",
      "blue",
    ]);
    assert.deepEqual(await page.locator(".transcript del").allInnerTexts(), [
      "Scarlet",
    ]);
    await click("Undo replacement");
    await page.getByText("Find and replace captions", { exact: true }).click();
    await click("Undo suggested cuts");
    assert.equal(await page.locator(".transcript del").count(), 0);
    await page.evaluate(
      'Object.defineProperty(window,"LanguageModel",{configurable:true,value:undefined});true',
    );
    await click("Auto-caption on this device");
    await page.getByText(/This browser needs an installed/).waitFor();
    assert.equal(await page.locator(".transcript button").count(), 3);
    assert.equal(audioRequests, 0);
    console.log(
      "Local audio handoff, unsupported browser fallback, Claude text review and undo passed",
    );
    await page.getByLabel("Paste transcript").fill("Red Blue");
    await click("Time words to audio");
    await page
      .getByText(/Timed 2 words on this device/)
      .waitFor({ timeout: 15000 });
    assert.equal(audioRequests, 0);
    await page.setViewportSize({ width: 390, height: 850 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
    await page.setViewportSize({ width: 1280, height: 850 });
    assert.deepEqual(await page.locator(".transcript button").allInnerTexts(), [
      "Red",
      "Blue",
    ]);
    await page.getByLabel("End (seconds)").fill("7");
    await click("Set timing");
    await page.getByText(/Keep this word between/).waitFor();
    await page.getByLabel("End (seconds)").fill("1.2");
    await click("Set timing");
    await page.getByText("Word timing updated.").waitFor();
    console.log(
      "Local alignment, overlap protection and timing adjustment passed",
    );
    await page.locator('input[accept=".srt,.vtt"]').setInputFiles({
      name: "test.srt",
      mimeType: "text/plain",
      buffer: Buffer.from(
        "1\n00:00:00,300 --> 00:00:01,200\nRed\n\n2\n00:00:05,000 --> 00:00:06,000\nBlue",
      ),
    });
    await page.getByText("Find and replace captions", { exact: true }).click();
    await page.getByLabel("Find word", { exact: true }).fill("red");
    await page.getByLabel("Replace with", { exact: true }).fill("Crimson");
    await click("Replace all");
    await page.getByText("Find and replace captions", { exact: true }).click();
    assert.equal(await page.getByLabel("Correct word").inputValue(), "Crimson");
    await page.getByLabel("Start (seconds)").fill("0.35");
    await click("Set timing");
    const words = () => page.locator(".transcript button").allInnerTexts();
    await cards.nth(1).dragTo(cards.first());
    assert.deepEqual(await words(), ["Blue", "Crimson"]);
    await click("Duplicate shot");
    assert.deepEqual(await words(), ["Blue", "Blue", "Crimson"]);
    await click("Undo cut");
    await click("Delete shot");
    assert.deepEqual(await words(), ["Crimson"]);
    await click("Keep before split");
    const earlyCaptions = await download("Download WebVTT");
    const { readFile } = await import("node:fs/promises");
    assert.match(
      await readFile(earlyCaptions, "utf8"),
      /00:00:00\.350 --> 00:00:01\.200\s+Crimson/,
    );
    console.log("Verified caption-only export before video rendering");
    await page.getByLabel("Output format").selectOption("landscape");
    await page.getByRole("combobox", { name: "Framing" }).selectOption("fit");
    assert.ok(await page.getByLabel("Follow movement and detail").isDisabled());
    assert.ok(await page.getByLabel(/Prioritize a face/).isDisabled());
    await page.getByText("Project backup", { exact: true }).click();
    const backup = await download("Download backup");
    await click("Save on device");
    await page.getByText("Device copy saved").waitFor();
    await page.reload({ waitUntil: "networkidle" });
    // The original tab saved under All accounts. The week planner in a
    // different tab selected a profile, which takes effect here on reload.
    const picker = page.locator(".rail .picker");
    await picker.locator("summary").getByText("@first_fixture").waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Open saved cut", exact: true })
        .count(),
      0,
    );
    await picker.locator("summary").click();
    await picker
      .getByRole("button", { name: "All accounts", exact: true })
      .click();
    await picker.locator("summary small").waitFor({ state: "detached" });
    await picker.locator("summary").click();
    await page.getByRole("button", { name: "Advanced editing" }).click();
    await click("Open saved cut");
    await page.getByText("Opened the device copy").waitFor();
    assert.equal(await brief.inputValue(), "Focus on red and blue");
    assert.equal(
      await page.getByLabel("Output format").inputValue(),
      "landscape",
    );
    assert.equal(
      await page.getByRole("combobox", { name: "Framing" }).inputValue(),
      "fit",
    );
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Advanced editing" }).click();
    await page.getByText("Project backup", { exact: true }).click();
    const inputBackup = page.locator('input[accept=".icsreel"]');
    await inputBackup.setInputFiles(backup);
    await page.getByText(/Backup opened/).waitFor({ timeout: 15000 });
    assert.equal(await brief.inputValue(), "Focus on red and blue");
    assert.equal(
      await page.getByLabel("Output format").inputValue(),
      "landscape",
    );
    await page
      .getByText("Speech captions & filler removal", { exact: true })
      .click();
    assert.deepEqual(await words(), ["Crimson"]);
    page.once("dialog", async (dialog) => {
      assert.match(dialog.message(), /this backup/);
      await dialog.accept();
    });
    await inputBackup.setInputFiles({
      name: "broken.icsreel",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("invalid"),
    });
    await page.getByText(/Could not open this backup/).waitFor();
    assert.deepEqual(await words(), ["Crimson"]);
    page.once("dialog", async (dialog) => {
      assert.match(dialog.message(), /Replace the saved copy/);
      await dialog.accept();
    });
    await click("Save on device");
    await page.getByText("Device copy saved").waitFor();
    console.log("Portable backup restore and invalid file handling passed");
    await page.setViewportSize({ width: 390, height: 850 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const [format, baseWidth, baseHeight, mp4] of [
      ["landscape", 1920, 1080, true],
      ["landscape", 1920, 1080],
      ["feed", 1080, 1350],
      ["square", 1080, 1080],
      ["portrait", 1080, 1920],
    ] as const) {
      await page.getByLabel("Export MP4").setChecked(!!mp4);
      await page.getByLabel("Output format").selectOption(format);
      if (format === "square")
        await page
          .getByRole("combobox", { name: "Framing" })
          .selectOption("fill");
      for (const scale of [1, 2]) {
        const width = baseWidth * scale,
          height = baseHeight * scale;
        const file = await download(
          scale === 1
            ? "Render HD"
            : Math.max(width, height) === 3840
              ? "Render 4K"
              : "Render 2×",
        );
        const report = JSON.parse(
          execFileSync(
            "ffprobe",
            [
              "-v",
              "error",
              "-show_entries",
              "stream=codec_name,width,height:format=duration",
              "-of",
              "json",
              file,
            ],
            { encoding: "utf8" },
          ),
        );
        assert.ok(
          report.streams.some(
            (s: { width: number; height: number; codec_name: string }) =>
              s.codec_name === (mp4 ? "h264" : "vp9") &&
              s.width === width &&
              s.height === height,
          ),
        );
        assert.ok(
          report.streams.some(
            (s: { codec_name: string }) =>
              s.codec_name === (mp4 ? "aac" : "opus"),
          ),
        );
        assert.ok(Math.abs(Number(report.format.duration) - 2) < 0.1);
        verifyMedia(file, format === "landscape" || format === "feed");
        console.log("Verified", mp4 ? "MP4" : "WebM", format, width, height);
      }
    }
    const srt = await download("Download edited SRT");

    assert.match(
      await readFile(srt, "utf8"),
      /00:00:00,350 --> 00:00:01,200\s+Crimson\s*$/,
    );
    const vtt = await download("Download WebVTT");
    assert.match(
      await readFile(vtt, "utf8"),
      /^WEBVTT\s+1\s+00:00:00\.350 --> 00:00:01\.200\s+Crimson\s*$/,
    );
    assert.deepEqual(errors, []);
    console.log(
      "Invite isolation, timeline, local recovery, mobile width, HD, 2× and 4K audio/video and subtitles passed",
    );
  } finally {
    await browser.close();
  }
}
async function main() {
  const { db, admin } = localBenchmark();
  const root = new Client({ connectionString: admin });
  await root.connect();
  const dir = await mkdtemp("/tmp/ics-editor-");
  const ids: string[] = [];
  try {
    for (const name of [
      "public",
      ".next",
      "node_modules",
      "next.config.mjs",
      "package.json",
    ])
      await symlink(resolve(name), resolve(dir, name));
    async function fixture() {
      const { person, id } = await provision(
        randomUUID() + "@example.test",
        null,
        new Date(),
      );
      ids.push(person.id);
      if (ids.length === 1)
        for (const handle of ["first_fixture", "second_fixture"])
          await social(person.id, id).connect({
            account: String(Math.floor(Math.random() * 1e14)),
            handle,
            sealed: "fixture",
            expires: new Date(Date.now() + 3600000),
          });
      const token = randomUUID();
      await adapter(host).createSession!({
        sessionToken: token,
        userId: person.id,
        expires: new Date(Date.now() + 600000),
      });
      return { email: person.email, token, id };
    }
    const included = await fixture(),
      credentials = await fixture(),
      excluded = await fixture();
    const server = spawn(
      process.execPath,
      [
        "--import",
        resolve("scripts/claude-fixture.mjs"),
        "node_modules/next/dist/bin/next",
        "start",
        "-H",
        "127.0.0.1",
        "-p",
        port,
      ],
      {
        cwd: dir,
        stdio: ["ignore", "pipe", "inherit"],
        env: {
          PATH: process.env.PATH,
          APP_URL: origin,
          RESEND_API_KEY: "browser-test-only",
          EMAIL_DOMAIN_VERIFIED: "true",
          EMAIL_FROM: "test@example.test",
          ANTHROPIC_API_KEY: "browser-test-only",
          ANTHROPIC_MODEL: "fixture",
          STUDIO_TRIAL_CREDITS: "10",
          REEL_SCENE_MATCHING: "true",
          ADMIN_HOST: "admin.localhost:" + port,
          DATABASE_URL: db,
          AUTH_SECRET: randomBytes(32).toString("hex"),
          STUDIO_ACCESS: "invite",
          STUDIO_INVITE_EMAILS: [included.email, credentials.email].join(","),
          VERCEL: "1",
          STORED_UPLOADS: "canvas",
          NODE_ENV: "production",
          NEXT_TELEMETRY_DISABLED: "1",
        },
      },
    );
    const closed = once(server, "close");
    try {
      await new Promise<void>((ok, fail) => {
        const timer = setTimeout(() => fail(Error("Startup timed out")), 30000);
        server.stdout.on("data", (chunk) => {
          if (chunk.toString().includes("Ready in")) {
            clearTimeout(timer);
            ok();
          }
        });
        server.once("exit", () => {
          clearTimeout(timer);
          fail(Error("Server exited"));
        });
      });
      await edit(
        dir,
        included.token,
        excluded.token,
        (browser) => emailFlow(browser, origin, dir, credentials.email, root),
        async () => {
          await root.query(
            "update instagram_accounts set unranked=$1::jsonb where workspace_id=$2 and handle='first_fixture'",
            [
              JSON.stringify([
                {
                  external: "ig:991",
                  title: "Studio walkthrough",
                  // Older partial imports predate the format field.
                  published: "2025-12-21T12:00:00.000Z",
                  likes: 0,
                  comments: 2,
                  permalink: null,
                },
              ]),
              included.id,
            ],
          );
        },
        async (page) => {
          if (!process.argv.includes("--agency-only"))
            await plannerFlow(page, origin, root, included.id);
          if (
            process.argv.includes("--agency-only") ||
            process.argv.includes("--customer-only")
          )
            await agencyFlow(page, origin, root, included.id);
        },
      );
    } finally {
      if (server.exitCode === null) server.kill("SIGTERM");
      const timer = setTimeout(() => server.kill("SIGKILL"), 5000);
      await closed;
      clearTimeout(timer);
    }
  } finally {
    try {
      await root.query("delete from studio_privacy_requests where email=$1", [
        signupEmail,
      ]);
      await root.query("delete from studio_waitlist where email=$1", [
        signupEmail,
      ]);
      await root.query("delete from audit_log where actor=any($1::uuid[])", [
        ids,
      ]);
      await root.query(
        "delete from workspaces where created_by=any($1::uuid[])",
        [ids],
      );
      await root.query("delete from users where id=any($1::uuid[])", [ids]);
    } finally {
      await root.end();
      await rm(dir, { recursive: true, force: true });
    }
  }
}
main()
  .catch((error: unknown) => {
    // Keep the failing fixture and line visible in CI without logging any request data.
    const location =
      error instanceof Error &&
      error.stack?.match(/scripts\/[a-z-]+\.ts:\d+/)?.[0];
    if (process.env.GITHUB_ACTIONS === "true" && location)
      console.error("::error::Browser check failed in " + location);
    throw error;
  })
  .finally(() => pool.end());
