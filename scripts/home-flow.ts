import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import type { BrowserContext } from "playwright-core";

export async function homeFlow(
  context: BrowserContext,
  origin: string,
  files: string[],
) {
  const p = await context.newPage();
  p.setDefaultTimeout(12000);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const home = () => p.goto(origin + "/overview", { waitUntil: "networkidle" });
  const shot = async (name: string) => {
    if (process.env.CREATOR_SHOTS)
      await p.screenshot({ path: "/tmp/av-" + name + ".png" });
  };
  try {
    await p.setViewportSize({ width: 1360, height: 940 });
    await home();
    const skip = p.getByRole("button", { name: "Skip guide", exact: true });
    if (await skip.isVisible()) await skip.click();
    await shot("home");
    for (const width of [320, 375, 430, 768]) {
      await p.setViewportSize({ width, height: 812 });
      await shot("home" + width);
      assert.ok(
        await p.evaluate(() => {
          const targets = [
            ...document.querySelectorAll(
              ".studio-dock > *, .shell button.help-launch",
            ),
          ]
            .map((el) => el.getBoundingClientRect())
            .sort((a, b) => a.left - b.left);
          return (
            targets.length === 6 &&
            targets.every(
              (r, i) =>
                r.width >= 44 &&
                r.height >= 44 &&
                r.right <= innerWidth + 0.1 &&
                (!i || r.left >= targets[i - 1].right - 0.1),
            )
          );
        }),
      );
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    await p.setViewportSize({ width: 375, height: 812 });
    const speak = p.getByRole("button", { name: "Speak an idea" });
    await speak.click();
    await p
      .getByLabel("Notes for this campaign")
      .fill(
        "We filmed at noon. Sunlight hit the wall. My tripod broke. I propped the phone on a stack of books.",
      );
    await p
      .getByRole("button", { name: "Create campaign drafts", exact: true })
      .click();
    await p
      .getByRole("button", { name: "Rebuild drafts", exact: true })
      .waitFor();
    await speak.click();
    const modal = p.getByRole("dialog", { name: "Create content" });
    for (const [label, format] of [
      [/Write a reel/, "Reel"],
      [/Create a story/, "Story"],
    ] as const) {
      await p.getByRole("button", { name: label }).click();
      const option = modal.getByRole("button", { name: format, exact: true });
      assert.equal(await option.getAttribute("aria-pressed"), "true");
      const idea = modal.getByLabel("Your idea");
      assert.equal(await idea.inputValue(), "");
      await idea.fill("Only for " + format);
      await p.keyboard.press("Escape");
      await option.waitFor({ state: "detached" });
    }
    await p.getByRole("button", { name: /Make a carousel/ }).click();
    assert.equal(await modal.getByLabel("Your idea").inputValue(), "");
    assert.equal(
      await modal
        .getByRole("button", { name: "Carousel", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    await modal
      .getByLabel("Your idea")
      .fill("Orchard window lighting in three steps");
    await modal
      .getByRole("button", { name: "Create draft · Free", exact: true })
      .click();
    await p.waitForURL("**/carousels/*");
    await p.getByText("Art direct the whole deck", { exact: true }).click();
    await p
      .getByText(/px at 360px|Small on mobile|Try fewer words/)
      .first()
      .waitFor();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    const path = new URL(p.url()).pathname;
    await home();
    assert.equal(
      await p
        .getByRole("link", { name: /Continue editing/ })
        .getAttribute("href"),
      path,
    );
    await shot("resume");
    await p.keyboard.press("Control+k");
    const finder = p.getByRole("dialog", { name: "Search studio" });
    const match = finder.locator('a[href="' + path + '"]');
    await match.waitFor();
    await shot("mobilefinder");
    await p.setViewportSize({ width: 1360, height: 940 });
    await shot("finder");
    const search = finder.getByRole("searchbox");
    await search.fill("Orchard");
    await match.waitFor();
    await shot("results");
    await search.press("ArrowDown");
    await p.keyboard.press("Enter");
    await p.waitForURL(origin + path);
    await home();
    const status = await p.evaluate(
      async () =>
        (
          await fetch("/api/studio-search", {
            method: "POST",
            body: new URLSearchParams({
              workspace: "wrong",
              user: "",
              account: "",
              term: "Orchard",
            }),
          })
        ).status,
    );
    assert.equal(status, 409);
    await p.getByLabel("Choose videos to edit").setInputFiles({
      name: "bad.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("bad"),
    });
    await p.getByRole("alert").filter({ hasText: "video files" }).waitFor();
    const clip = await readFile(files[0]);
    const uploads: string[] = [];
    p.on("request", (req) => {
      // The profile picker also uses multipart. Look for actual file parts or the sample video.
      const body = req.postDataBuffer();
      if (
        /video\//.test(req.headers()["content-type"] ?? "") ||
        body?.includes("filename=") ||
        body?.includes(clip.subarray(0, 64)) ||
        body?.includes("sample.webm")
      )
        uploads.push(new URL(req.url()).pathname);
    });
    await p
      .getByRole("region", { name: "Start creating" })
      .evaluate((el, base64) => {
        const buf = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(
          new File([buf], "sample.webm", { type: "video/webm" }),
        );
        el.dispatchEvent(
          new DragEvent("drop", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
      }, clip.toString("base64"));
    await p.waitForURL("**/reels#quick-cut");
    await p.getByRole("button", { name: "Advanced editing" }).click();
    await p
      .locator(".cut-drop")
      .getByText(/Replace footage/)
      .waitFor({ timeout: 25000 });
    await shot("homereel");
    const tools = p.getByRole("group", { name: "Edit your reel" });
    const action = (name: string) =>
      tools.getByRole("button", { name, exact: true });
    const trim = p.getByRole("slider", { name: /Trim start/ });
    await trim.press("End");
    const start = Number(await trim.inputValue());
    assert.ok(start > 0);
    await p.waitForFunction((time) => {
      const v = document.querySelector<HTMLVideoElement>(
        "video[aria-label='Source shot 1']",
      );
      return v && Math.abs(v.currentTime - time) < 0.1;
    }, start);
    await shot("scrub");
    await action("Style").click();
    assert.ok(
      await p
        .getByLabel("Edit with text")
        .evaluate((el) => el === document.activeElement),
    );
    await p
      .getByLabel("Edit with text")
      .fill("Balance my voice, keep my natural pauses");
    await p.getByRole("button", { name: "Apply instructions" }).click();
    const balance = p.getByLabel(/Balance voice/);
    assert.ok(await balance.isChecked());
    await p.getByText("My editing style", { exact: true }).click();
    await p.getByRole("button", { name: "Save current style" }).click();
    await balance.uncheck();
    await p.getByRole("button", { name: "Apply saved style" }).click();
    assert.ok(await balance.isChecked());
    await p.getByLabel("Lock quiet pauses").check();
    assert.equal(await p.getByLabel("Trim quiet pauses").isDisabled(), true);
    assert.equal(await p.getByLabel("Trim quiet pauses").isChecked(), false);
    await p.getByLabel(/Learn from my exports/).check();
    await p.getByLabel(/Start new edits/).check();
    await p.getByText("Choose what to apply", { exact: true }).click();
    await p.getByRole("checkbox", { name: "Color", exact: true }).uncheck();
    await p.getByLabel(/Skip learning from this edit/).check();
    assert.equal(
      await p.getByRole("checkbox", { name: "Color", exact: true }).isChecked(),
      false,
    );
    await p.getByRole("button", { name: "Forget style" }).click();
    assert.equal(await p.getByLabel("Lock quiet pauses").isChecked(), false);
    assert.equal(
      await p.getByLabel(/Learn from my exports/).isChecked(),
      false,
    );
    const references = p.getByText("Editing presets and reference video", {
      exact: true,
    });
    await references.click();
    await p.getByLabel("Match a reference video").setInputFiles(files);
    await p
      .getByText("Samples ready.", { exact: true })
      .waitFor({ timeout: 30000 });
    await p.getByLabel("Color reference").selectOption("0");
    await p.getByLabel("Pacing reference").selectOption("1");
    await p.getByLabel("Mix caption placement").selectOption("upper");
    await p.getByLabel("Mix name").fill("Interview");
    await p.getByRole("button", { name: "Save mix on this device" }).click();
    await p.getByRole("button", { name: "Clear samples" }).click();
    await p.getByRole("button", { name: "Apply Interview" }).click();
    await p.getByText(/Interview applied/).waitFor();
    assert.ok(await balance.isChecked());
    assert.equal(
      await p
        .getByRole("combobox", { name: "Caption placement", exact: true })
        .inputValue(),
      "upper",
    );
    await references.click();
    await action("Captions").click();
    await p
      .locator("details[open] > summary")
      .filter({ hasText: "Speech captions & filler removal" })
      .waitFor();
    await action("Trim").click();
    await p.setViewportSize({ width: 375, height: 812 });
    await action("Trim").click();
    await shot("cutmobile");
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await action("Preview").click();
    const player = p.getByLabel("Edited reel", { exact: true });
    await player.waitFor({ timeout: 60000 });
    await player.evaluate(async (node) => {
      const v = node as HTMLVideoElement;
      v.muted = true;
      await v.play();
      v.pause();
    });
    assert.ok(
      await player.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const bar = document
          .querySelector('[aria-label="Edit your reel"]')!
          .getBoundingClientRect();
        const dock = document
          .querySelector(".studio-dock")!
          .getBoundingClientRect();
        return b.top > bar.bottom && b.bottom < dock.top;
      }),
    );
    await shot("cutpreview");
    for (const [width, height] of [
      [320, 568],
      [812, 375],
      [375, 812],
    ]) {
      await p.setViewportSize({ width, height });
      await player.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await shot("preview" + width);
      assert.ok(
        await player.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const dock = document
            .querySelector(".studio-dock")!
            .getBoundingClientRect();
          const bar = document
            .querySelector('[aria-label="Edit your reel"]')!
            .getBoundingClientRect();
          return (
            rect.top >= Math.max(0, bar.bottom) - 1 &&
            rect.bottom <= dock.top + 1 &&
            document.documentElement.scrollWidth <= innerWidth
          );
        }),
        "Unobstructed preview at " + width,
      );
    }
    await p.getByRole("button", { name: "Polish & preview" }).click();
    await p
      .getByText(/Preview ready without speech cleanup/)
      .waitFor({ timeout: 60000 });
    await p.locator('input[accept=".srt,.vtt"]').setInputFiles({
      name: "lesson.srt",
      mimeType: "text/plain",
      buffer: Buffer.from(
        "1\n00:00:00,000 --> 00:00:00,800\nTry this workshop idea.\n",
      ),
    });
    await p.getByText(/Imported captions/).waitFor();
    await p.getByRole("button", { name: "Polish & preview" }).click();
    await p
      .getByText(/Preview ready. Check captions/)
      .waitFor({ timeout: 60000 });
    assert.ok(!(await p.getByLabel("Trim quiet pauses").isChecked()));
    await action("Export").click();
    assert.ok(
      await p
        .getByRole("group", { name: "Preview and export" })
        .evaluate((el) => el === document.activeElement),
    );
    await p
      .getByRole("button", { name: "Save on device", exact: true })
      .click();
    await p.getByText("Device copy saved at", { exact: false }).waitFor();
    await p.getByRole("link", { name: /Turn kept caption/ }).click();
    await p.getByText("One recording, seven drafts").waitFor();
    await p.getByText("Try this workshop idea.", { exact: true }).waitFor();
    assert.ok(!p.url().includes("workshop"));
    p.once("dialog", (dialog) => dialog.accept());
    await p.getByRole("button", { name: "Create seven drafts · Free" }).click();
    await p.getByText("7 of 7 drafted").waitFor({ timeout: 45000 });
    await home();
    const reopen = p.getByRole("button", { name: /Reopen saved cut/ });
    await reopen.waitFor();
    await shot("savedcut");
    await reopen.click();
    await p
      .getByText("Opened the device copy from", { exact: false })
      .waitFor({ timeout: 20000 });
    await p.getByRole("button", { name: "Advanced editing" }).click();
    await p
      .locator(".cut-drop")
      .getByText(/Replace footage/)
      .waitFor();
    await tools.waitFor();
    assert.equal(Number(await trim.inputValue()), start);
    await home();
    await reopen.waitFor();
    await p.setViewportSize({ width: 1360, height: 940 });
    const picker = p.locator(".rail .picker");
    await picker.locator("summary").click();
    await picker
      .getByRole("button", { name: "@first_fixture", exact: true })
      .click();
    await picker.locator("summary").getByText("@first_fixture").waitFor();
    await reopen.waitFor({ state: "detached" });
    await p.keyboard.press("Control+k");
    await finder.getByRole("searchbox").fill("Orchard");
    await finder.getByText("No matches for @first_fixture").waitFor();
    assert.equal(await match.count(), 0);
    assert.deepEqual(uploads, []);
    assert.deepEqual(errors, []);
    console.log(
      "Home creation, search, local video drop, editing shortcuts, rendered preview and device restore passed.",
    );
  } catch (e) {
    await shot("homefail");
    throw e;
  } finally {
    await p.close();
  }
}
