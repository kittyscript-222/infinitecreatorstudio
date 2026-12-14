import assert from "node:assert/strict";
import type { BrowserContext } from "playwright-core";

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
    assert.equal(await cards.count(), 36);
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
    assert.equal(await cards.count(), 36);
    await first.getByText(/Try this between/).click();
    await first.getByText("Create ideas").click();
    await page.waitForURL("**/ideas?**", { waitUntil: "networkidle" });
    assert.equal(
      await page.locator("textarea[name=topic]:visible").inputValue(),
      "Try this between two back-to-back calls.",
    );
    await open();
    await page.setViewportSize({ width: 375, height: 812 });
    await browse();
    await page.getByLabel("Filter platform").selectOption("Instagram");
    assert.equal(await cards.count(), 12);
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
    await first.getByText("Carousel", { exact: true }).click();
    await page.waitForURL("**/carousels?**", { waitUntil: "networkidle" });
    assert.equal(
      await page.locator("textarea[name=topic]:visible").inputValue(),
      "What actually happens in a hypnosis session?",
    );
    await open();
    await button("YouTube").click();
    await page.getByLabel("Research focus").fill("Film lighting");
    await button("Research trends").click();
    await first
      .getByText("Film lighting", { exact: true })
      .waitFor({ timeout: 12000 });
    assert.equal(
      await first.locator("a[target=_blank]").getAttribute("href"),
      "https://example.org/light",
    );
    await first.getByText(/Move the camera closer/).click();
    await first.getByText("Create ideas").click();
    await page.waitForURL("**/ideas?**", { waitUntil: "networkidle" });
    assert.equal(
      await page.locator("textarea[name=topic]:visible").inputValue(),
      "Move the camera closer",
    );
    console.log(
      "Trend Radar search, dismissal recovery, simulated web research, sources and both editor handoffs passed",
    );
  } finally {
    await page.close();
  }
}
