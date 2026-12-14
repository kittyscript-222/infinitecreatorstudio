import assert from "node:assert/strict";
import type { BrowserContext } from "playwright-core";
export async function helpFlow(context: BrowserContext, origin: string) {
  const page = await context.newPage();
  try {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(origin + "/overview", { waitUntil: "networkidle" });
    const dialog = page.getByRole("dialog");
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await dialog.getByText("Welcome to your studio").waitFor();
    await button("Next").click();
    await button("Back").click();
    await button("Skip guide").click();
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await dialog.count(), 0);
    const dock = await page.locator(".studio-dock").boundingBox();
    const help = await button("Open help").boundingBox();
    assert.ok(help && dock && help.y + help.height < dock.y && help.x > 300);
    await button("Open help").click();
    await dialog.getByText("On this page").waitFor();
    const search = dialog.getByRole("searchbox");
    await search.fill("no-such-feature");
    await dialog.getByText(/No matching guides/).waitFor();
    await search.fill("retakes");
    await dialog.getByText(/Check sync after trimming/).waitFor();
    assert.equal(
      await dialog.getByText("Open tool →").getAttribute("href"),
      "/reels",
    );
    assert.ok(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth));
    await search.clear();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.ok(
      await button("Open help").evaluate((b) => b === document.activeElement),
    );
    await page.setViewportSize({ width: 1280, height: 850 });
    await button("Open help").click();
    await button("Start the welcome guide").click();
    for (let i = 0; i < 3; i++) await button("Next").click();
    await dialog.getByText("Plan my week").click();
    await page.waitForURL(origin + "/week", { waitUntil: "networkidle" });
    await button("Open help").click();
    assert.equal(
      await dialog.locator("summary").first().innerText(),
      "Create my week",
    );
    await button("Close help").click();
    await page.goto(origin + "/editor", { waitUntil: "networkidle" });
    await button("Open help").click();
    await dialog.getByText("Guest video editor").click();
    await dialog.getByText(/Guest edits stay on this device/).waitFor();
    console.log(
      "Welcome, skip, replay, help search, mobile dock, keyboard and public editor help passed",
    );
  } finally {
    await page.close();
  }
}
