import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import type { Page } from "playwright-core";

export async function guestFlow(page: Page, origin: string, clip: string) {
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
  page.on("request", watch);
  await page.getByLabel("Select footage").setInputFiles(clip);
  await page
    .getByText(/Single take in recording order/)
    .waitFor({ timeout: 12000 });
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
  const [downloaded] = await Promise.all([
    page.waitForEvent("download", { timeout: 90000 }),
    page.getByRole("button", { name: "Render HD", exact: true }).click(),
  ]);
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
  page.once("dialog", async (dialog) => {
    assert.match(dialog.message(), /guest copy/);
    await dialog.accept();
  });
  await page
    .getByRole("button", { name: "Save on device", exact: true })
    .click();
  await page.getByText("Device copy saved").waitFor();
  page.off("request", watch);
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
