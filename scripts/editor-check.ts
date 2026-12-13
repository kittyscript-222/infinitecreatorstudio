import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { Client } from "pg";
import { adapter } from "../lib/auth/adapter";
import { pool, provision } from "../lib/db/scoped";
import { localBenchmark } from "./local-benchmark";

const host = "127.0.0.1:3192",
  origin = "http://" + host;
async function edit(dir: string, token: string, denied: string) {
  const files = ["red", "blue"].map((color) => {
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
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.name));
    // Forbid off-origin requests, including calls to third-party services.
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    const login = async (value: string) => {
      await page
        .context()
        .addCookies([{ name: "authjs.session-token", value, url: origin }]);
      await page.goto(origin + "/reels", { waitUntil: "networkidle" });
    };
    await login(denied);
    assert.equal(new URL(page.url()).pathname, "/login");
    await login(token);
    const click = (name: string) =>
      page.getByRole("button", { name, exact: true }).click();
    // A browser with stalled AI discovery must still produce an offline cut.
    await page.evaluate(`Object.defineProperty(window, "LanguageModel", {
          configurable: true,
          value: { availability: () => new Promise(() => {}) },
        }); true`);
    const brief = page.getByLabel("Editing brief (optional)");
    await brief.fill("Focus on red and blue");
    await page.getByLabel("Select footage").setInputFiles(files);

    const summary = page
      .locator(".quick-cut strong")
      .filter({ hasText: /shots/ });
    await summary.waitFor({ timeout: 8000 }).catch(async (error) => {
      console.log((await page.locator(".quick-cut").innerText()).slice(0, 850));
      throw error;
    });
    const actual = Number(
      (await summary.innerText()).split("·")[1].trim().slice(0, -1),
    );
    // The WebM audio track may include a few milliseconds of encoder delay.
    assert.ok(
      Math.abs(actual - 8) < 0.1,
      "Unexpected montage length " + actual,
    );
    await click("Use file order");
    const cards = page.locator(".cut-strip button");
    assert.equal(await cards.count(), 2);
    await page
      .getByText("Speech captions & filler removal", { exact: true })
      .click();
    await page.locator('input[accept=".srt"]').setInputFiles({
      name: "test.srt",
      mimeType: "text/plain",
      buffer: Buffer.from(
        "1\n00:00:00,300 --> 00:00:01,200\nRed\n\n2\n00:00:05,000 --> 00:00:06,000\nBlue",
      ),
    });
    await page.getByLabel("Correct word").fill("Crimson");
    const words = () => page.locator(".transcript button").allInnerTexts();
    await cards.nth(1).dragTo(cards.first());
    assert.deepEqual(await words(), ["Blue", "Crimson"]);
    await click("Duplicate shot");
    assert.deepEqual(await words(), ["Blue", "Blue", "Crimson"]);
    await click("Undo cut");
    await click("Delete shot");
    assert.deepEqual(await words(), ["Crimson"]);
    await click("Keep before split");
    await page.getByLabel("Output format").selectOption("landscape");
    await page.getByRole("combobox", { name: "Framing" }).selectOption("fit");
    assert.ok(await page.getByLabel("Follow movement and detail").isDisabled());
    await click("Save on device");
    await page.getByText("Device copy saved").waitFor();
    await page.reload({ waitUntil: "networkidle" });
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
    await page.setViewportSize({ width: 390, height: 850 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    async function download(name: string) {
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 90000 }),
        click(name),
      ]);
      return file.path();
    }
    for (const [format, width, height] of [
      ["landscape", 1920, 1080],
      ["feed", 1080, 1350],
      ["square", 1080, 1080],
      ["portrait", 1080, 1920],
    ] as const) {
      await page.getByLabel("Output format").selectOption(format);
      if (format === "square")
        await page
          .getByRole("combobox", { name: "Framing" })
          .selectOption("fill");
      const file = await download("Render HD");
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
          (s: { width: number; height: number }) =>
            s.width === width && s.height === height,
        ),
      );
      assert.ok(
        report.streams.some(
          (s: { codec_name: string }) => s.codec_name === "opus",
        ),
      );
      assert.ok(Math.abs(Number(report.format.duration) - 2) < 0.1);
      console.log("Verified", format, width, height);
    }
    const srt = await download("Download edited SRT");
    const { readFile } = await import("node:fs/promises");
    assert.match(
      await readFile(srt, "utf8"),
      /00:00:00,300 --> 00:00:01,200\s+Crimson\s*$/,
    );
    assert.deepEqual(errors, []);
    console.log(
      "Invite isolation, timeline, local recovery, mobile width, HD audio/video and subtitles passed",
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
      ".next",
      "node_modules",
      "next.config.mjs",
      "package.json",
    ])
      await symlink(resolve(name), resolve(dir, name));
    async function fixture() {
      const { person } = await provision(
        randomUUID() + "@example.test",
        null,
        new Date(),
      );
      ids.push(person.id);
      const token = randomUUID();
      await adapter(host).createSession!({
        sessionToken: token,
        userId: person.id,
        expires: new Date(Date.now() + 600000),
      });
      return { email: person.email, token };
    }
    const included = await fixture(),
      excluded = await fixture();
    const server = spawn(
      process.execPath,
      [
        "node_modules/next/dist/bin/next",
        "start",
        "-H",
        "127.0.0.1",
        "-p",
        "3192",
      ],
      {
        cwd: dir,
        stdio: ["ignore", "pipe", "inherit"],
        env: {
          PATH: process.env.PATH,
          APP_URL: origin,
          ADMIN_HOST: "admin.localhost:3192",
          DATABASE_URL: db,
          AUTH_SECRET: randomBytes(32).toString("hex"),
          STUDIO_ACCESS: "invite",
          STUDIO_INVITE_EMAILS: included.email,
          VERCEL: "1",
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
      await edit(dir, included.token, excluded.token);
    } finally {
      if (server.exitCode === null) server.kill("SIGTERM");
      const timer = setTimeout(() => server.kill("SIGKILL"), 5000);
      await closed;
      clearTimeout(timer);
    }
  } finally {
    try {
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
main().finally(() => pool.end());
