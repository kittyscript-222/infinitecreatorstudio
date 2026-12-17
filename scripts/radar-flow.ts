import assert from "node:assert/strict";
import type { BrowserContext, Dialog, Locator } from "playwright-core";

export async function radarFlow(context: BrowserContext, origin: string) {
  const page = await context.newPage();
  try {
    await page.setViewportSize({ width: 1440, height: 1050 });
    const open = () =>
      page.goto(origin + "/trends", { waitUntil: "networkidle" });
    await open();
    const cards = page.locator(".radar-card");
    const first = cards.first();
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const total = await cards.count();
    assert.ok(total >= 42);
    const top = async () =>
      (await cards.locator("h2").allTextContents()).slice(0, 6);
    const before = await top();
    const credit = await page.locator(".credit-balance").first().textContent();
    await page.reload({ waitUntil: "networkidle" });
    const after = await top();
    assert.ok(after.every((t) => !before.includes(t)));
    await button("Refresh feed").click();
    await page.getByText(/Showing another selection/).waitFor();
    assert.ok((await top()).every((t) => ![...before, ...after].includes(t)));
    assert.equal(
      await page.locator(".credit-balance").first().textContent(),
      credit,
    );
    assert.equal(await cards.count(), total);
    assert.equal(
      (await first.boundingBox())?.y,
      (await cards.nth(1).boundingBox())?.y,
    );
    if (process.env.RADAR_SCREENSHOTS)
      await page.screenshot({ path: "/tmp/radar-desktop.png" });
    const browse = () => page.locator(".radar-browse summary").click();
    await browse();
    await page.getByLabel("Search trend index").fill("nervous system");
    assert.equal(await cards.count(), 1);
    await first.getByText("Dismiss", { exact: true }).click();
    await page.reload({ waitUntil: "networkidle" });
    await browse();
    await button("Dismissed (1)").click();
    await button("Restore").click();
    await button("Back to index").click();
    assert.equal(await cards.count(), total);
    const reset = cards.filter({
      hasText: "The Nervous System Reset Explainer",
    });
    const mechanism = cards.filter({ hasText: "The Myth vs. Mechanism Card" });
    const save = async (card: Locator) => {
      await card.getByRole("button", { name: "Save to Idea Bank" }).click();
      await card
        .getByRole("link", { name: "Open saved ideas" })
        .waitFor({ timeout: 10000 });
    };
    await reset.getByText(/Try this between/).click();
    const openingScore = await reset.locator(".radar-score").innerText();
    await reset.getByText(/^Opening check ·/).click();
    await reset.getByText(/It cannot predict reach/).waitFor();
    const atSave = await top();
    await save(reset);
    await save(mechanism);
    assert.deepEqual(await top(), atSave);
    await reset.getByText("Create ideas").click();
    await page.waitForURL("**/ideas?**", { waitUntil: "networkidle" });
    assert.equal(
      await page.locator("textarea[name=topic]:visible").inputValue(),
      "Try this between two back-to-back calls.",
    );
    await open();
    await browse();
    await page.getByLabel("Sort examples").selectOption("personal");
    await page
      .getByText(/Similar to your saves/)
      .first()
      .waitFor();
    await page.getByLabel("Sort examples").selectOption("default");
    await mechanism.getByRole("link", { name: "Open saved ideas" }).click();
    await page.waitForURL("**/ideas", { waitUntil: "networkidle" });
    const ideas = page.locator(".bank-card");
    await ideas.nth(1).waitFor({ timeout: 10000 });
    assert.equal(await ideas.count(), 2);
    await ideas.first().getByText("Shared collection · Assign").click();
    await ideas.first().getByLabel("Label for managers").fill("Studio spring");
    await button("Save shared label").click();
    await ideas
      .first()
      .getByText("Shared collection · Studio spring")
      .waitFor();
    await page.reload({ waitUntil: "networkidle" });
    await ideas
      .first()
      .getByText("Shared collection · Studio spring")
      .waitFor();
    await ideas.first().getByText("Collection · Add").click();
    await ideas.first().getByLabel("Collection name").fill("Launch ideas");
    await button("Save collection").click();
    await page.reload({ waitUntil: "networkidle" });
    await page
      .locator("summary")
      .filter({ hasText: /^Collections$/ })
      .click();
    await button("Launch ideas").click();
    assert.equal(await ideas.count(), 1);
    await button("Reset collection").click();
    assert.equal(await ideas.count(), 2);
    if (process.env.RADAR_SCREENSHOTS)
      await page.screenshot({ path: "/tmp/ideas-desktop.png" });
    await page.locator(".bank-tabs").getByText("Grow", { exact: true }).click();
    await page.waitForURL("**/ideas?goal=Grow", { waitUntil: "networkidle" });
    await ideas.nth(1).waitFor({ state: "detached", timeout: 8000 });
    assert.equal(await ideas.count(), 1);
    await page.getByLabel("Search Idea Bank").fill("back-to-back");
    await page.getByLabel("Idea source").selectOption("radar");
    await button("Find ideas").click();
    await page.waitForURL(/origin=radar/);
    assert.equal(await ideas.count(), 1);
    assert.equal(
      await ideas.getByLabel("Hook score").innerText(),
      openingScore.trim(),
    );
    await ideas.getByText("Build a week from this idea").click();
    await page.waitForURL("**/week?idea=*");
    const replacePlan = (d: Dialog) => d.accept();
    page.once("dialog", replacePlan);
    await button("Plan seven posts · Free").click();
    await page.getByText(/Seven briefs ready/).waitFor();
    page.off("dialog", replacePlan);
    await page.goBack({ waitUntil: "networkidle" });
    await ideas.locator(".bank-alt").first().click();
    const alternate = (await ideas.locator("h2").innerText()).slice(1, -1);
    assert.ok(!alternate.includes("back-to-back"));
    await ideas.getByText("Carousel", { exact: true }).click();
    await page.waitForURL(/carousels.*hook=/);
    assert.equal(
      await page.locator("textarea[name=topic]:visible").inputValue(),
      alternate,
    );
    await page.goto(origin + "/ideas?goal=Grow", { waitUntil: "networkidle" });
    await button("Hide on this device").click();
    await page.reload({ waitUntil: "networkidle" });
    await button("Show hidden (1)").click();
    await button("Show on this device").click();
    await ideas.getByText("Reel script").click();
    await page.waitForURL("**/reels?**", { waitUntil: "networkidle" });
    assert.equal(
      await page.locator("textarea[name=topic]:visible").inputValue(),
      "Try this between two back-to-back calls.",
    );
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(origin + "/ideas", { waitUntil: "networkidle" });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.RADAR_SCREENSHOTS) {
      await ideas.first().evaluate((el) => el.scrollIntoView());
      await page.screenshot({ path: "/tmp/ideas-mobile.png" });
    }
    const directions = ideas.first().getByText("One source, ten directions");
    await directions.click();
    const format = ideas.first().getByLabel("Creative direction");
    await format.selectOption("7");
    assert.equal(await format.locator("option").count(), 10);
    assert.match(
      await ideas.first().getByLabel("Working brief").inputValue(),
      /Newsletter/,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await directions.click();
    await ideas
      .first()
      .getByRole("link", { name: "Carousel", exact: true })
      .click();
    await page.waitForURL("**/carousels?**", { waitUntil: "networkidle" });
    assert.equal(
      await page.locator("textarea[name=topic]:visible").inputValue(),
      "What actually happens in a hypnosis session?",
    );
    await open();
    await browse();
    await page.getByLabel("Filter platform").selectOption("Instagram");
    assert.equal(await cards.count(), total / 2);
    await browse();
    if (process.env.RADAR_SCREENSHOTS) {
      await first.evaluate((el) => el.scrollIntoView());
      await page.screenshot({ path: "/tmp/radar-mobile.png" });
    }
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await mechanism.getByText("Carousel", { exact: true }).click();
    await page.waitForURL("**/carousels?**", { waitUntil: "networkidle" });
    assert.equal(
      await page.locator("textarea[name=topic]:visible").inputValue(),
      "What actually happens in a hypnosis session?",
    );
    await open();
    await button("TikTok").click();
    await page.getByLabel("Research focus").fill("Film lighting");
    await button("Research trends").click();
    await first
      .getByText("Film lighting", { exact: true })
      .waitFor({ timeout: 12000 });
    assert.equal(
      await first.locator("a[target=_blank]").getAttribute("href"),
      "https://example.org/light",
    );
    const balance = page.locator(".credit-balance").first();
    const afterSearch = await balance.textContent();
    const repeat = page.locator(".radar-repeat input");
    await repeat.check({ timeout: 5000 });
    await button("Refresh feed").click();
    await page.getByText(/Showing another selection/).waitFor();
    assert.ok(await repeat.isChecked());
    await page.reload({ waitUntil: "networkidle" });
    // The search fixture always returns the same post. No new charge or retry.
    await page
      .getByText(/This search repeated a recent result/)
      .waitFor({ timeout: 10000 });
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await balance.textContent(), afterSearch);
    assert.equal(await cards.count(), total + 1);
    assert.equal(await page.getByText(/This search repeated/).count(), 0);
    const film = cards.filter({ hasText: "Move the camera closer" });
    await film.getByText(/Move the camera closer/).click();
    await save(film);
    await film.getByText("Create ideas").click();
    await page.waitForURL("**/ideas?**", { waitUntil: "networkidle" });
    assert.equal(
      await page.locator("textarea[name=topic]:visible").inputValue(),
      "Move the camera closer",
    );
    await page.goto(origin + "/ideas", { waitUntil: "networkidle" });
    assert.equal(
      await ideas.first().locator("details a").first().getAttribute("href"),
      "https://example.org/light",
    );
    page.once("dialog", (d) => d.accept());
    await ideas
      .first()
      .getByRole("button", { name: "Remove from Idea Bank" })
      .click();
    await ideas.nth(2).waitFor({ state: "detached", timeout: 10000 });
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await ideas.count(), 2);
    // Keep the previous view on screen even on a slow mobile navigation.
    await page.route(
      (url) => url.origin === origin && url.pathname === "/planner",
      async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 400));
        await route.continue();
      },
    );
    const transition = await page.evaluateHandle(() => {
      let blank = false;
      const observer = new MutationObserver(() => {
        if (
          !document.querySelector(".shell aside")?.getClientRects().length ||
          !document.querySelector("#main h1")?.getClientRects().length
        )
          blank = true;
      });
      observer.observe(document.body, { childList: true, subtree: true });
      return () => {
        observer.disconnect();
        return blank;
      };
    });
    await page.locator('.studio-dock a[href="/planner"]').click();
    await page.waitForURL("**/planner");
    await page
      .getByRole("heading", { name: "Your month, blocked out" })
      .waitFor({ timeout: 10000 });
    assert.equal(
      await transition.evaluate((stop) => stop()),
      false,
      "Studio disappeared during navigation",
    );
    await transition.dispose();
    // Run the extra two searches with a fresh fixture balance.
    if (process.argv.includes("--radar-only")) {
      await open();
      await button("TikTok").click();
      await page.getByLabel("Research focus").fill("Window lighting");
      await button("Research trends").click();
      await first
        .getByText("Window lighting", { exact: true })
        .waitFor({ timeout: 10000 });
      await repeat.check();
      await page.reload({ waitUntil: "networkidle" });
      await first
        .getByText(/Try bouncing the light/)
        .waitFor({ timeout: 10000 });
      assert.ok(await repeat.isChecked());
      assert.equal(await cards.count(), total + 3);
      await repeat.uncheck();
      await page.reload({ waitUntil: "networkidle" });
      assert.equal(await cards.count(), total + 3);
      assert.equal(await page.getByText(/This search repeated/).count(), 0);
      assert.equal(await first.getByText(/Try bouncing the light/).count(), 0);
    }
    console.log(
      "Trend Radar search, dismissal recovery, simulated web research, Idea Bank saves, filters, recovery, archive and both editor handoffs passed",
    );
  } finally {
    await page.close();
  }
}
