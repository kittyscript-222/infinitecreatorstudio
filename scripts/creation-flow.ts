import sharp from "sharp";
import { unzipSync } from "fflate";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import type { BrowserContext } from "playwright-core";

export async function creationFlow(
  context: BrowserContext,
  origin: string,
  files: string[],
) {
  const p = await context.newPage();
  const button = (name: string) => p.getByRole("button", { name, exact: true });
  const modal = p.getByRole("dialog", { name: "Create content" });
  const shot = async (name: string) => {
    if (process.env.CREATOR_SHOTS)
      await p.screenshot({ path: "/tmp/creator-" + name + ".png" });
  };
  try {
    p.setDefaultTimeout(12000);
    await p.setViewportSize({ width: 360, height: 816 });
    await p.goto(origin + "/overview", { waitUntil: "networkidle" });
    if (await button("Skip guide").isVisible())
      await button("Skip guide").click();
    if (process.argv.includes("--creator-only")) {
      await p.setViewportSize({ width: 1360, height: 920 });
      await p.goto(origin + "/settings/design", { waitUntil: "networkidle" });
      const nav = p.locator(".rail .picker");
      await nav.locator("summary").click();
      await nav
        .getByRole("button", { name: "@first_fixture", exact: true })
        .click();
      await p.getByLabel("Voice for Claude").fill("A direct friendly voice");
      await p
        .getByLabel("Who reads this account?")
        .fill("Studio photographers");
      await button("Botanical").click();
      await button("Save design").click();
      await p.getByText("Saved for new drafts", { exact: true }).waitFor();
      await p.reload({ waitUntil: "networkidle" });
      assert.equal(
        await p.getByLabel("Voice for Claude").inputValue(),
        "A direct friendly voice",
      );
      await p.goto(origin + "/overview", { waitUntil: "networkidle" });
      await p.setViewportSize({ width: 360, height: 816 });
    }
    await button("Create").click();
    await modal.getByLabel("Your idea").fill("Three tips for window light");
    await shot("mobile");
    assert.ok(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await p.setViewportSize({ width: 1360, height: 920 });
    await shot("create");
    await button("Story").click();
    const brief = modal
      .locator("summary")
      .filter({ hasText: /^Creative brief/ });
    await brief.click();
    await modal.getByText(/Show a moment, the decision/).waitFor();
    await brief.click();
    await modal
      .locator("summary")
      .filter({ hasText: /^Customize/ })
      .click();
    await modal
      .getByRole("combobox", { name: "Goal", exact: true })
      .selectOption("Brand");
    await modal
      .getByRole("combobox", { name: "Platform", exact: true })
      .selectOption("TikTok");
    await p.keyboard.press("Escape");
    await modal.waitFor({ state: "hidden" });
    await button("Create").click();
    await modal.getByText(/Customize · Brand.*TikTok/).waitFor();
    assert.equal(
      await modal.getByLabel("Your idea").inputValue(),
      "Three tips for window light",
    );
    assert.equal(await button("Story").getAttribute("aria-pressed"), "true");
    await button("Link").click();
    await modal
      .getByLabel(/Reference link/)
      .fill("https://example.org/reference");
    await button("Create draft · Free").click();
    await p.waitForURL("**/carousels/*#stories");
    await p
      .getByRole("button", { name: "Export stories", exact: true })
      .waitFor();
    await p.waitForFunction(
      () =>
        document.querySelector("canvas.artboard")?.getAttribute("height") ===
        "1920",
    );
    assert.equal(
      await p.getByRole("link", { name: /Reference/ }).getAttribute("href"),
      "https://example.org/reference",
    );
    const storyId = new URL(p.url()).pathname.split("/").pop();
    await shot("story");
    const [download] = await Promise.all([
      p.waitForEvent("download", { timeout: 60000 }),
      button("Export stories").click(),
    ]);
    const slides = unzipSync(await readFile(await download.path()));
    const frame = await sharp(slides["slide-01.png"]).metadata();
    assert.deepEqual([frame.width, frame.height], [1080, 1920]);
    const first = p.getByRole("textbox", { name: "Slide 1", exact: true });
    const original = await first.inputValue();
    await button("Refine copy").click();
    await button("Apply").click();
    assert.notEqual(await first.inputValue(), original);
    const variation = await first.inputValue();
    await first.fill("A new opening");
    assert.equal(await button("Undo rewrite").count(), 0);
    await first.fill(variation);
    await button("Undo rewrite").click();
    assert.equal(await first.inputValue(), original);
    await first.fill("Watch how the shadows change");
    await p
      .getByText(/Saved · v2/)
      .first()
      .waitFor();
    await p.reload({ waitUntil: "networkidle" });
    assert.equal(await first.inputValue(), "Watch how the shadows change");
    if (process.argv.includes("--creator-only")) {
      await button("Assistant").click();
      await p
        .getByLabel("What should Claude change?")
        .fill("Show the example first");
      await button("Preview rewrite · 5 credits").click();
      await p.getByText("Claude’s variation").waitFor();
      await button("Apply").click();
      assert.equal(await first.inputValue(), "Film the first take");
      await button("Undo rewrite").click();
      assert.equal(await first.inputValue(), "Watch how the shadows change");
    }
    await button("Repurpose").click();
    await modal.getByText(/Customize · Brand.*TikTok/).waitFor();
    assert.equal(await button("Reel").getAttribute("aria-pressed"), "true");
    await button("Create draft · Free").click();
    await p.waitForURL("**/reels/*");
    const scriptId = new URL(p.url()).pathname.split("/").pop();
    await p.getByRole("link", { name: /Adapt for email/ }).click();
    await p.waitForURL("**/audience/campaigns?from=*");
    assert.equal(
      await p.getByLabel("Subject", { exact: true }).inputValue(),
      "Watch how the shadows change",
    );
    await button("+ Add section").click();
    await p.getByLabel("Message 2", { exact: true }).fill("A new section.");
    await button("Move section 2 up").click();
    assert.equal(
      await p.getByLabel("Message", { exact: true }).inputValue(),
      "A new section.",
    );
    await button("Forest").click();
    await button("Save for review").click();
    await p.getByText("Campaign saved.", { exact: true }).waitFor();
    await p.setViewportSize({ width: 360, height: 816 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.reload({ waitUntil: "networkidle" });
    assert.equal(
      await p.getByLabel("Message", { exact: true }).inputValue(),
      "A new section.",
    );
    await p.getByLabel("Subject", { exact: true }).fill("A different window");
    await button("Update draft").click();
    await p
      .getByRole("heading", {
        name: "A different window",
        exact: true,
        level: 3,
      })
      .waitFor();
    await p
      .getByRole("link", { name: "Segments & flows", exact: true })
      .click();
    await p.getByLabel("Segment name").fill("Workshop leads");
    await p.getByLabel("With tag", { exact: true }).fill("workshop");
    await p.getByLabel("Exclude tag").fill("vip");
    await button("Save segment").click();
    await p
      .getByRole("link", { name: "Create flow", exact: true })
      .first()
      .click();
    await p.getByLabel("Flow name").fill("Workshop sequence");
    assert.equal(await p.getByLabel("Exclude tag").inputValue(), "vip");
    for (const i of [1, 2]) {
      await p.getByLabel("Subject " + i, { exact: true }).fill("Subject " + i);
      await p
        .getByLabel("Message " + i, { exact: true })
        .fill("Workshop message " + i);
    }
    await button("Save flow for review").click();
    await p
      .getByRole("heading", { name: "Workshop sequence", exact: true })
      .waitFor();
    const sequence = p
      .getByRole("heading", { name: "Workshop sequence", exact: true })
      .locator("..");
    await sequence.getByText("Review send times", { exact: true }).click();
    await sequence
      .getByLabel("First send")
      .fill(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 16));
    await sequence.getByText("Email 2", { exact: true }).waitFor();
    await sequence.getByText(/Preview only/).waitFor();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p
      .getByRole("link", { name: "Create campaign", exact: true })
      .first()
      .click();
    await p
      .getByRole("heading", { name: "New newsletter", exact: true })
      .waitFor();
    assert.equal(
      await p.getByLabel("With tag", { exact: true }).inputValue(),
      "workshop",
    );
    assert.equal(await p.getByLabel("Exclude tag").inputValue(), "vip");
    await p.setViewportSize({ width: 1360, height: 920 });
    await p.goto(origin + "/content/" + storyId, { waitUntil: "networkidle" });
    await p.locator('canvas.artboard[height="1920"]').waitFor();
    const [storyBundle] = await Promise.all([
      p.waitForEvent("download"),
      button("Download Story files").click(),
    ]);
    const story = unzipSync(await readFile(await storyBundle.path()));
    assert.equal((await sharp(story["slide-01.png"]).metadata()).height, 1920);
    await p.goto(origin + "/content/" + scriptId, { waitUntil: "networkidle" });
    await p.evaluate(
      'Object.defineProperty(navigator,"clipboard",{configurable:true,value:undefined}); true',
    );
    await button("Copy caption").click();
    const caption = await p.getByLabel("Caption to copy").inputValue();
    const [scriptBundle] = await Promise.all([
      p.waitForEvent("download"),
      button("Download script files").click(),
    ]);
    const script = unzipSync(await readFile(await scriptBundle.path()));
    assert.equal(new TextDecoder().decode(script["caption.txt"]), caption);
    assert.ok(
      new TextDecoder().decode(script["script.vtt"]).startsWith("WEBVTT"),
    );
    assert.ok(new TextDecoder().decode(script["script.srt"]).includes(" --> "));
    assert.ok(
      new TextDecoder()
        .decode(script["script.txt"])
        .includes("Watch how the shadows change"),
    );
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await shot("post-files");
    await p.goto(origin + "/content", { waitUntil: "networkidle" });
    await shot("library");
    await button("Create").click();
    await modal.getByLabel("Video files").setInputFiles(files);
    await modal.getByRole("link", { name: /Continue to Reel Studio/ }).click();
    await button("Build rough cut").click();
    await p
      .locator(".cut-drop")
      .getByText(/Replace footage/)
      .waitFor({ timeout: 25000 });
    console.log(
      "Create dialog, story canvas, reference, undo, autosave, repurposing and footage handoff passed",
    );
  } catch (e) {
    await shot("failure");
    throw e;
  } finally {
    await p.close();
  }
}
