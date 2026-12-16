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
    await dialog
      .getByLabel("What do you teach or sell?")
      .fill("building a portfolio");
    await dialog
      .getByText(/Where should you start with building a portfolio/)
      .waitFor();
    await button("Next").click();
    await button("Back").click();
    await button("Skip guide").click();
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await dialog.count(), 0);
    // A browser failure must not replace the page or send the rejected payload.
    const response = page.waitForResponse(
      (r) => r.url() === origin + "/api/diagnostics",
    );
    await page.evaluate(() => {
      const event = new PromiseRejectionEvent("unhandledrejection", {
        promise: Promise.resolve(),
        reason: new Error("private sample transcript"),
      });
      window.dispatchEvent(event);
      window.dispatchEvent(event);
    });
    const result = await response;
    assert.equal(result.status(), 204);
    const event = result.request().postDataJSON();
    assert.deepEqual(Object.keys(event).sort(), [
      "category",
      "operation",
      "reference",
    ]);
    assert.equal(event.operation, "browser.promise");
    const alert = page
      .locator("aside")
      .filter({ hasText: "Support reference" });
    await alert.getByText(new RegExp(event.reference)).waitFor();
    assert.ok(!(await alert.innerText()).includes("private sample transcript"));
    await alert.getByRole("button", { name: "Dismiss" }).click();
    await alert.waitFor({ state: "hidden" });
    const dock = await page.locator(".studio-dock").boundingBox();
    const help = await button("Open help").boundingBox();
    const last = await page.locator(".studio-dock a").last().boundingBox();
    assert.ok(
      help &&
        dock &&
        last &&
        help.y >= dock.y &&
        help.x >= last.x + last.width &&
        help.x + help.width <= 375,
    );
    await button("Open help").click();
    await dialog.getByText("On this page").waitFor();
    await dialog.getByRole("button", { name: "Report a bug" }).click();
    await dialog.locator('textarea[name="detail"]').fill("Test playback issue");
    const screenshot = await page.screenshot();
    await dialog.locator('input[name="file"]').setInputFiles({
      name: "report.png",
      mimeType: "image/png",
      buffer: Buffer.concat([screenshot, Buffer.alloc(600001)]),
    });
    await dialog.getByRole("button", { name: "Submit report" }).click();
    await dialog.getByText(/File attached/).waitFor();
    await dialog
      .getByText("Thanks. Your feedback is saved privately.")
      .waitFor();
    await dialog.getByText("Test playback issue").waitFor();
    await dialog.getByRole("button", { name: /Back/ }).click();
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
    await page.goto(origin + "/content/00000000-0000-4000-8000-000000000000", {
      waitUntil: "networkidle",
    });
    await page
      .getByRole("heading", { name: "This item isn’t available" })
      .waitFor();
    await page.getByRole("link", { name: "Return to workspace" }).click();
    await page.waitForURL(origin + "/overview");
    console.log(
      "Welcome, skip, replay, help search, mobile dock, keyboard and public editor help passed",
    );
  } finally {
    await page.close();
  }
}
