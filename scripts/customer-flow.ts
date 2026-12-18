import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { BrowserContext } from "playwright-core";

export async function customerFlow(
  context: BrowserContext,
  origin: string,
  partial: () => Promise<void>,
) {
  const page = await context.newPage();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const open = async (path: string) => {
    await page.goto(origin + path, { waitUntil: "networkidle" });
  };
  const shot = async (name: string) => {
    if (process.env.CREATOR_SHOTS)
      await page.screenshot({ path: "/tmp/av-" + name + ".png" });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      name + " overflow",
    );
  };
  try {
    page.setDefaultTimeout(11000);
    await page.setViewportSize({ width: 1360, height: 940 });
    await open("/customers");
    if (await button("Skip guide").isVisible())
      await button("Skip guide").click();
    await button("Start the interview").click();
    await page.getByLabel("Profile name").fill("Workshop hosts");
    await page
      .getByLabel(/Who are they/)
      .fill("Consultants planning a workshop");
    await button("Continue").click();
    await page
      .getByLabel(/How do they describe/)
      .fill("I keep posting and nobody signs up.");
    await page.getByLabel(/What would a good/).fill("Fill the first ten seats");
    await page
      .getByLabel(/Which phrases/)
      .fill("My first ten seats\nA quiet room");
    await shot("interview");
    await button("Continue").click();
    await button("Add objection").click();
    await page
      .getByLabel("What do they say?")
      .fill("Can I miss the live session?");
    await page
      .getByLabel("How would you answer?")
      .fill("A recording is included.");
    await button("Save profile").click();
    await button("Edit profile").waitFor();
    await page.reload({ waitUntil: "networkidle" });
    await button("Create a post").click();
    const modal = page.getByRole("dialog", { name: "Create content" });
    const customer = modal.getByLabel("Who is this for?");
    const id = await customer.inputValue();
    assert.ok(id && id !== "auto");
    await page.keyboard.press("Escape");
    await open("/offers");
    const form = page.locator('form:has([name="avatarId"])').last();
    await form.locator('[name="name"]').fill("Workshop series");
    await form.locator('[name="price"]').fill("50");
    await form
      .locator('[name="details"]')
      .fill("Three sessions with a recording.");
    await form.getByLabel("Default customer").selectOption(id);
    await form.locator('[name="keyword"]').fill("STOP");
    await form.getByText(/opts people out/).waitFor();
    await form.locator('[name="keyword"]').fill("SEATS");
    await form.locator('[name="name"]').fill("   ");
    await button("Add offer").click();
    await form.getByText("Enter a product or service name.").waitFor();
    assert.equal(await form.locator('[name="keyword"]').inputValue(), "SEATS");
    await form.locator('[name="name"]').fill("Workshop series");
    await button("Add offer").click();
    await page.getByText("For Workshop hosts", { exact: true }).waitFor();
    await open("/customers");
    assert.match(await page.title(), /Customer Profiles/);
    await button("Answer objection 1").click();
    await shot("objection");
    await button("Use this idea").click();
    assert.match(
      await modal.getByLabel("Your idea").inputValue(),
      /A recording is included/,
    );
    assert.equal(await customer.inputValue(), id);
    await modal
      .getByRole("combobox", { name: "Offer", exact: true })
      .locator("option:checked")
      .filter({ hasText: "Workshop series" })
      .waitFor({ state: "attached" });
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "hidden" });
    await button("Create").click();
    await modal.getByLabel("Your idea").fill("Planning your first workshop");
    await modal.getByRole("button", { name: "Carousel", exact: true }).click();
    await modal
      .locator("summary")
      .filter({ hasText: /^Customize/ })
      .click();
    await modal
      .getByRole("combobox", { name: "Goal", exact: true })
      .selectOption("Sell");
    await modal
      .getByRole("combobox", { name: "Offer", exact: true })
      .selectOption({ label: "Workshop series" });
    await modal
      .locator("span.hint")
      .filter({ hasText: /In their words.*My first ten seats/ })
      .waitFor();
    await modal
      .locator("summary")
      .filter({ hasText: /Creative brief · Qualified inquiries/ })
      .click();
    await modal.getByText(/Can I miss the live session/).waitFor();
    await button("Create draft · Free").click();
    await page.waitForURL("**/carousels/*");
    const reader = page.getByLabel("Who is this for?").first();
    assert.equal(await reader.inputValue(), id);
    assert.ok(
      (
        await page
          .locator("textarea")
          .evaluateAll((nodes) =>
            nodes.map((n) => (n as HTMLTextAreaElement).value),
          )
      ).some((s) => s.includes("A recording is included.")),
    );
    const draftUrl = page.url();
    await open("/customers");
    await page.getByRole("link", { name: /Sell\s*1/ }).waitFor();
    await shot("reader-mix");
    await page.getByRole("link", { name: /Sell\s*1/ }).click();
    await page.waitForURL(/goal=Sell/);
    assert.equal(
      await page.getByLabel("Customer profile", { exact: true }).inputValue(),
      id,
    );
    await page.locator("article").first().waitFor();
    await page.getByRole("link", { name: /Needs a date\s*1/ }).click();
    await page.waitForURL(/plan=undated/);
    const queue = page.url();
    assert.equal(new URL(queue).searchParams.get("reader"), id);
    await shot("filtered-library");
    await page
      .getByRole("link", { name: /Choose a date/ })
      .first()
      .click();
    await page.waitForURL(/planner\?piece=/);
    const selectedDraft = new URL(draftUrl).pathname.split("/").pop();
    assert.equal(new URL(page.url()).searchParams.get("piece"), selectedDraft);
    assert.equal(
      await page.locator(".choices select").first().inputValue(),
      selectedDraft,
    );
    const searchDraft = page.getByRole("searchbox", {
      name: "Search unscheduled drafts",
    });
    await searchDraft.fill("unlikely_draft_999999");
    await page.getByText("No matching drafts.").waitFor();
    await button("Clear search").click();
    assert.equal(await searchDraft.inputValue(), "");
    const day = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    await page.locator('.choices input[type="date"]').fill(day);
    await page.locator(".choices select").last().selectOption("America/Lima");
    await page.locator('.choices input[type="time"]').fill("12:30");
    await button("Plan post").click();
    await button("Unschedule").waitFor();
    await page.goBack();
    await page.waitForURL(queue);
    await page.getByRole("link", { name: /Upcoming\s*1/ }).click();
    await page.waitForURL(/plan=upcoming/);
    await page.setViewportSize({ width: 390, height: 844 });
    const dated = page.getByRole("link", { name: /View in planner/ });
    await dated.scrollIntoViewIfNeeded();
    await shot("dated-mobile");
    assert.ok((await dated.innerText()).includes(day));
    await dated.click();
    await page.waitForURL(/planner\?piece=/);
    const zone = page.locator(".choices select").last();
    assert.equal(await zone.inputValue(), "America/Lima");
    await zone.selectOption("UTC");
    assert.equal(
      await page.locator('.choices input[type="time"]').inputValue(),
      "17:30",
    );
    const agenda = page.getByRole("region", { name: "Monthly agenda" });
    await agenda.waitFor();
    const scheduled = agenda.locator("article").filter({
      has: page.locator('a[href="/content/' + selectedDraft + '"]'),
    });
    assert.equal(await scheduled.locator("time").innerText(), "17:30");
    await scheduled.getByRole("button", { name: "Reschedule" }).click();
    assert.ok(
      await page
        .locator('.choices input[type="date"]')
        .evaluate((el) => el === document.activeElement),
    );
    await button("Month").click();
    await page.locator(".month-grid").waitFor();
    await button("Agenda").click();
    await scheduled.scrollIntoViewIfNeeded();
    await shot("calendar-export");
    const [calendar] = await Promise.all([
      page.waitForEvent("download"),
      button("Export month (.ics)").click(),
    ]);
    const events = await readFile(await calendar.path(), "utf8");
    assert.ok(
      events.includes("DTSTART:" + day.replaceAll("-", "") + "T173000Z"),
    );
    assert.ok(
      events.replaceAll("\r\n ", "").includes("/content/" + selectedDraft),
    );
    await button("Unschedule").click();
    await page.getByText("Returned to unscheduled").waitFor();
    await page.goBack();
    await page.setViewportSize({ width: 1360, height: 940 });
    await page.getByRole("link", { name: /Needs a date\s*1/ }).click();
    await page.waitForURL(queue);
    await page.getByRole("link", { name: /Choose a date/ }).waitFor();
    const loaded = await page.evaluate(() => performance.timeOrigin);
    await page.getByLabel("Content goal").selectOption("Grow");
    await button("Search").click();
    await page.getByText("No matching posts", { exact: true }).waitFor();
    await button("New post").click();
    assert.equal(await page.evaluate(() => performance.timeOrigin), loaded);
    assert.equal(await customer.inputValue(), id);
    await modal.getByText(/Customize · Grow/).waitFor();
    await page.keyboard.press("Escape");
    await page.goto(draftUrl, { waitUntil: "networkidle" });
    const slide = (n: number) => page.getByLabel("Slide " + n, { exact: true });
    const second = await slide(2).inputValue();
    const third = await slide(3).inputValue();
    await page.setViewportSize({ width: 375, height: 812 });
    await button("Move slide 2 down").click();
    assert.equal(await slide(3).inputValue(), second);
    assert.equal(await slide(2).inputValue(), third);
    await shot("slide-order");
    await button("Undo").click();
    assert.equal(await slide(2).inputValue(), second);
    await button("Redo").click();
    assert.equal(await slide(3).inputValue(), second);
    await button("Undo").click();
    if (await button("Duplicate slide 2").isEnabled()) {
      await button("Duplicate slide 2").click();
      assert.equal(await slide(3).inputValue(), second);
      await button("Remove slide 3").click();
      assert.equal(await slide(3).inputValue(), third);
      await button("Add after slide 2").click();
      assert.equal(await slide(3).inputValue(), "");
      assert.ok(await button("Save changes").isDisabled());
      await button("Undo").click();
    }
    await page.setViewportSize({ width: 1360, height: 940 });
    await reader.selectOption("");
    await button("Save changes").click();
    await page
      .getByText(/Saved · v2/)
      .first()
      .waitFor();
    await button("Undo").click();
    assert.equal(await reader.inputValue(), id);
    await button("Redo").click();
    assert.equal(await reader.inputValue(), "");
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await reader.inputValue(), "");
    await open("/performance");
    await button("Explore sample report").waitFor();
    await shot("first-report");
    await button("Explore sample report").click();
    await button("Compare posts").click();
    await page.getByRole("combobox", { name: "Post A", exact: true }).waitFor();
    await button("Close example").click();
    await page.setViewportSize({ width: 375, height: 840 });
    await shot("first-report-mobile");
    await button("Add one post").click();
    await page.locator('[name="title"]').waitFor();
    await page.getByText("+ Add past post").click();
    await page.setViewportSize({ width: 1360, height: 940 });
    await open("/performance");
    for (const [title, reach, likes, saves, comments, shares] of [
      ["Three ways to open a workshop", 1200, 100, 48, 21, 16],
      ["Choosing a venue", 900, 31, 6, 3, 1],
      ["A first look at the studio", 980, 12, 3, 1, 1],
    ] as const) {
      await page.getByText("+ Add past post").click();
      await page.locator('[name="title"]').fill(title);
      await page.locator('[name="published"]').fill("2026-01-05T17:00");
      for (const [k, v] of Object.entries({
        reach,
        likes,
        saves,
        comments,
        shares,
      }))
        await page.locator('[name="' + k + '"]').fill(String(v));
      await button("Log post").click();
      await page.getByText(title, { exact: true }).first().waitFor();
    }
    const best = page
      .locator("article")
      .filter({ hasText: "Three ways to open a workshop" })
      .first();
    await best.getByText("#1", { exact: true }).waitFor();
    await best.getByText("15.42%").filter({ visible: true }).waitFor();
    await best.getByText("What worked").waitFor();
    await best.getByText("Where it lagged").waitFor();
    const analysis = best.getByText("Analyze the opening · Numbered list");
    await analysis.click();
    await best.getByText(/There isn’t enough history/).waitFor();
    await analysis.click();
    await shot("analytics");
    await page.getByLabel("Trend metric").selectOption("saves");
    const chart = page.getByRole("group", { name: "Saves by post" });
    await chart.getByRole("button", { name: /Three ways/ }).click();
    await page
      .getByRole("region", { name: "Explore results" })
      .scrollIntoViewIfNeeded();
    await shot("chart");
    await best.getByRole("button", { name: "Compare", exact: true }).click();
    const pair = page.getByRole("table").filter({ hasText: "Post A" });
    await pair.getByText("15.42%").waitFor();
    const other = page.getByRole("combobox", { name: "Post B", exact: true });
    await other.selectOption({ index: 2 });
    await button("Per 1,000 reached").click();
    await pair.getByText("83.33", { exact: true }).waitFor();
    await shot("comparison");
    await page.setViewportSize({ width: 375, height: 840 });
    await shot("comparison-mobile");
    await button("Post trends").click();
    await shot("chart-mobile");
    await page.getByRole("link", { name: "7 days", exact: true }).click();
    await page.getByText("No posts match these filters").waitFor();
    await page.getByRole("link", { name: "Show all posts →" }).click();
    await best.scrollIntoViewIfNeeded();
    await shot("analytics-mobile");
    await best.getByRole("button", { name: "Draft follow-up" }).click();
    assert.equal(
      await modal.getByLabel("Your idea").inputValue(),
      "Three ways to open a workshop",
    );
    await modal.getByLabel("Follow-up test").selectOption("comments");
    await shot("followup-mobile");
    await button("Create draft · Free").click();
    await page.waitForURL("**/carousels/*");
    assert.ok(
      (
        await page
          .locator("textarea")
          .evaluateAll((nodes) =>
            nodes.map((n) => (n as HTMLTextAreaElement).value),
          )
      ).some((value) => value.includes("What surprised you the first time")),
    );
    await open("/performance");
    await page.getByText("Import past posts from CSV").click();
    for (const saves of [10, 25]) {
      await page.getByLabel("Results CSV").setInputFiles({
        name: "results.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "Title,Published,Format,Post ID,Reach,Likes,Comments,Saves,Shares\nWorkshop recap,2025-12-19,Carousel,555,500,80,3," +
            saves +
            ",10\nNo metrics,2025-12-16,Reel,556,0,0,0,,0",
        ),
      });
      await page.getByText("1 ready · 1 to fix").waitFor();
      await shot("csv-mobile");
      await button("Import 1 post · skip 1").click();
      await page.getByText(/Imported 1 post/).waitFor();
      const imported = page
        .locator("article")
        .filter({ hasText: "Workshop recap" });
      await imported
        .locator("b")
        .filter({ hasText: saves === 10 ? "20.60%" : "23.60%" })
        .waitFor();
      assert.equal(await imported.count(), 1);
    }
    const recap = page.locator("article").filter({ hasText: "Workshop recap" });
    await recap.getByText(/Metric history · 2 readings/).click();
    await recap.getByText("+15 interactions").waitFor();
    await shot("history-mobile");
    await recap.getByRole("button", { name: "Update metrics" }).click();
    const metrics = page.getByRole("dialog", { name: "Post metrics" });
    await metrics.getByLabel("Saves").fill("30");
    await metrics.getByText("24.60% engagement").waitFor();
    await button("Save metrics").click();
    await recap.getByText(/Metric history · 3 readings/).waitFor();
    await partial();
    await open("/performance");
    await page.getByText(/Waiting for Insights/).click();
    await button("Complete metrics").click();
    assert.equal(await metrics.getByLabel(/Likes/).inputValue(), "0");
    assert.equal(
      await metrics.getByLabel(/Likes/).getAttribute("readonly"),
      "",
    );
    await metrics.getByLabel("Post format").selectOption("Reel");
    await metrics.getByLabel("Reach").fill("2000");
    await metrics.getByLabel("Saves").fill("15");
    await metrics.getByLabel("Shares").fill("8");
    await shot("complete-mobile");
    await button("Save metrics").click();
    await page.getByText(/Completed manually/).waitFor();
    await page.reload({ waitUntil: "networkidle" });
    await page.getByText(/Completed manually/).waitFor();
    assert.equal(await page.getByText(/Waiting for Insights/).count(), 0);
    await page
      .getByLabel("Search posts", { exact: true })
      .fill("Workshop recap");
    await button("Apply filters").click();
    await page.getByText("1 of 5 posts").waitFor();
    await recap.waitFor();
    await shot("history-mobile");
    await page
      .getByRole("link", { name: "Clear filters", exact: true })
      .click();
    await page.getByText("5 of 5 posts").waitFor();
    await page.getByRole("link", { name: "Reel", exact: true }).click();
    await page.getByText("1 of 5 posts").waitFor();
    await page.getByText("1.25%", { exact: true }).first().waitFor();
    await button("Export report").click();
    const report = page.getByRole("dialog", { name: "Export report" });
    await report.getByText("2,000", { exact: true }).waitFor();
    await report.getByText("Studio walkthrough").waitFor();
    await shot("report-mobile");
    const file = page.waitForEvent("download");
    await button("Download CSV").click();
    const downloaded = await file;
    assert.ok(downloaded.suggestedFilename().endsWith(".csv"));
    const csv = await readFile(await downloaded.path(), "utf8");
    assert.match(csv, /Studio walkthrough/);
    assert.match(csv, /Completed manually/);
    assert.doesNotMatch(csv, /Workshop recap/);
    assert.equal(csv.trim().split("\r\n").length, 2);
    await button("Close report").click();
    await page.getByRole("link", { name: "All formats", exact: true }).click();
    await page.getByText("5 of 5 posts").waitFor();
    const order = page.getByLabel("Sort posts by", { exact: true });
    const top = page.locator("article").first();
    await order.selectOption("reach");
    await top.getByText("Studio walkthrough").waitFor();
    await top.getByText("#5", { exact: true }).waitFor();
    await order.selectOption("saves");
    await top.getByText("Three ways to open a workshop").waitFor();
    await order.selectOption("savesRate");
    await top.getByText("60.00 per 1,000").waitFor();
    await top.getByText("Workshop recap").waitFor();
    await order.scrollIntoViewIfNeeded();
    await shot("sort-mobile");
    await page.setViewportSize({ width: 1360, height: 940 });
    await button("Export report").click();
    await report.getByText("Workshop recap").waitFor();
    await shot("report");
    await page.emulateMedia({ media: "print" });
    const table = page.locator('table[aria-label="Post breakdown"]');
    await table.waitFor();
    assert.equal(await table.locator("tbody tr").count(), 5);
    assert.equal(await page.locator("#performance-start").isVisible(), false);
    const pdf = await page.pdf({
      format: "A4",
      margin: { top: "12mm", bottom: "12mm", left: "12mm", right: "12mm" },
      path: process.env.CREATOR_SHOTS ? "/tmp/av-report.pdf" : undefined,
    });
    assert.ok(pdf.length > 10000);
    await page.emulateMedia({ media: "screen" });
    await button("Close report").click();
    await page.setViewportSize({ width: 375, height: 840 });
    await open("/customers");
    await shot("customer-mobile");
    await open("/automations");
    await button("SEATS").click();
    await page.getByText("Replies are off in Automations").waitFor();
    await page.getByLabel("Reply mode").selectOption("assisted");
    await button("All day").click();
    await page.getByText("Ready for your review").waitFor();
    await shot("rules-mobile");
    const keywordPreview = page.getByText("Check every keyword", {
      exact: true,
    });
    await keywordPreview.click();
    const summary = page
      .locator("summary")
      .filter({ hasText: /Workshop series · 5\/5 passed/ });
    await summary.click();
    await page
      .getByText("Pass · Opt-out · Opted out", { exact: true })
      .waitFor();
    await keywordPreview.click();
    await summary.waitFor({ state: "detached" });
    await button("STOP").click();
    await page.getByText("Opted out").waitFor();
    await button("Talk to a person").click();
    await page.getByText(/Sensitive request/).waitFor();
    await button("SEATS").click();
    await page.getByText("Message age and previous replies").click();
    await page.getByRole("combobox", { name: "Received" }).selectOption("24");
    await page.getByText("Outside the 24-hour reply window").waitFor();
    await page.getByRole("combobox", { name: "Received" }).selectOption("0");
    await page.getByLabel("End hour").selectOption("8");
    await page.getByLabel("Start hour").selectOption("9");
    assert.ok(await button("Save rules").isDisabled());
    await page.setViewportSize({ width: 1360, height: 940 });
    await button("All day").click();
    await button("Save rules").click();
    await page.getByText("Rules saved", { exact: true }).waitFor();
    await open("/automations");
    assert.equal(await page.getByLabel("Reply mode").inputValue(), "assisted");
    await page.getByText("Ready for your review").waitFor();
    await shot("automations");
    const note = page
      .locator("details")
      .filter({
        has: page.locator("summary").filter({ hasText: "Voice note ·" }),
      })
      .first();
    await note.locator("summary").click();
    const audio = execFileSync("ffmpeg", [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=1",
      "-f",
      "wav",
      "pipe:1",
    ]);
    await note.locator("input[type=file]").setInputFiles({
      name: "reply.wav",
      mimeType: "audio/wav",
      buffer: audio,
    });
    await button("Save voice note").click();
    await note.getByText("Voice note saved.").waitFor();
    await open("/automations");
    await note.locator("summary").click();
    await page.setViewportSize({ width: 375, height: 840 });
    await button("Test voice reply · SEATS").click();
    await page.getByText("Voice note selected", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("Reply mode").inputValue(), "assisted");
    await button("Preview matched recording").click();
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll("audio")).some(
        (a) => a.duration > 0.8,
      ),
    );
    await button("STOP").click();
    await page.getByText("Opted out").waitFor();
    assert.equal(await page.locator("audio").count(), 0);
    await page.getByLabel("Simulate Autopilot").uncheck();
    await button("Listen to saved note").click();
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll("audio")).some(
        (a) => a.duration > 0.8 && a.duration < 1.2,
      ),
    );
    await note.locator("audio").evaluate(async (player) => {
      player.scrollIntoView({ block: "center" });
      await (player as HTMLAudioElement).play();
      (player as HTMLAudioElement).pause();
    });
    await shot("voice-note-mobile");
    page.once("dialog", (dialog) => void dialog.accept());
    await button("Remove note").click();
    await note.getByText("Voice note removed.").waitFor();
    await page.setViewportSize({ width: 1360, height: 940 });
    await page.getByLabel("Reply mode").selectOption("manual");
    await button("Save rules").click();
    await page.getByText("Rules saved", { exact: true }).waitFor();
    console.log(
      "Interview, offer defaults, post reader override and ranked dashboard passed",
    );
  } catch (e) {
    if (process.env.CREATOR_SHOTS)
      await page.screenshot({ path: "/tmp/av-fail.png" });
    throw e;
  } finally {
    await page.close();
  }
}
