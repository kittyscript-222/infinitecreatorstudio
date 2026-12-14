import assert from "node:assert/strict";
import type { BrowserContext } from "playwright-core";

export async function customerFlow(context: BrowserContext, origin: string) {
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
    await button("Add offer").click();
    await page.getByText("For Workshop hosts", { exact: true }).waitFor();
    await button("Create").click();
    await modal.getByLabel("Your idea").fill("Planning your first workshop");
    await modal.getByRole("button", { name: "Carousel", exact: true }).click();
    await modal.locator("summary").click();
    await modal
      .getByRole("combobox", { name: "Goal", exact: true })
      .selectOption("Sell");
    await modal
      .getByRole("combobox", { name: "Offer", exact: true })
      .selectOption({ label: "Workshop series" });
    await modal.getByText(/In their words.*My first ten seats/).waitFor();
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
    await reader.selectOption("");
    await button("Save changes").click();
    await page
      .getByText(/Saved · v2/)
      .first()
      .waitFor();
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await reader.inputValue(), "");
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
    await best.getByText("15.42%").waitFor();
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
      await imported.getByText(saves === 10 ? "20.60%" : "23.60%").waitFor();
      assert.equal(await imported.count(), 1);
    }
    await open("/customers");
    await shot("customer-mobile");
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
