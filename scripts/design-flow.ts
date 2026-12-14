import assert from "node:assert/strict";
import type { BrowserContext } from "playwright-core";

export async function designFlow(context: BrowserContext, origin: string) {
  const page = await context.newPage();
  try {
    const open = () =>
      page.goto(origin + "/settings/design", { waitUntil: "networkidle" });
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await open();
    if (await button("Skip guide").isVisible())
      await button("Skip guide").click();
    async function balance() {
      const billing = await context.newPage();
      try {
        await billing.goto(origin + "/billing", { waitUntil: "networkidle" });
        return parseInt(
          await billing
            .getByRole("heading", { name: /^\d+ credits$/ })
            .innerText(),
          10,
        );
      } finally {
        await billing.close();
      }
    }
    const start = await balance();
    const name = page.getByLabel("Style name");
    const original = await name.inputValue();
    assert.equal(
      await page.locator("fieldset button[aria-pressed]").count(),
      10,
    );
    for (const width of [1440, 375, 320]) {
      await page.setViewportSize({ width, height: 1050 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (process.env.DESIGN_SCREENSHOTS)
        await page.screenshot({ path: "/tmp/design" + width + ".png" });
    }
    await button("Botanical").click();
    const prompt = page.getByLabel("Describe your changes");
    await prompt.fill("Low contrast");
    await button("Generate variation · 1 credit").click();
    await page
      .getByText(/Your credit was returned/)
      .waitFor({ timeout: 10000 });
    assert.equal(await balance(), start);
    await prompt.fill("Switch to navy and gold");
    await button("Generate variation · 1 credit").click();
    await page.getByText(/Variation added/).waitFor({ timeout: 10000 });
    assert.equal(await name.inputValue(), "Evening garden");
    assert.equal(await balance(), start - 1);
    await button("Swap with previous").click();
    assert.equal(await name.inputValue(), "Botanical");
    await open();
    assert.equal(await name.inputValue(), original);
    await page.getByLabel("Recent workspace designs").selectOption("0");
    assert.equal(await name.inputValue(), "Evening garden");
    await button("Save design").click();
    await page.getByText("Saved for new drafts").waitFor({ timeout: 10000 });
    await open();
    assert.equal(await name.inputValue(), "Evening garden");
    assert.equal(
      await page.getByLabel("Paper", { exact: true }).inputValue(),
      "#101838",
    );
    console.log(
      "Design gallery, rejected contrast, simulated Claude variation, recovery and explicit activation passed",
    );
  } finally {
    await page.close();
  }
}
