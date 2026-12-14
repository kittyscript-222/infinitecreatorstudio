import type { BrowserContext } from "playwright-core";
import assert from "node:assert/strict";

export async function weekFlow(context: BrowserContext, origin: string) {
  const p = await context.newPage();
  try {
    await p.setViewportSize({ width: 375, height: 812 });
    await p.goto(origin + "/week", { waitUntil: "networkidle" });
    const pick = async (name: string) => {
      const nav = p.locator(".mobile");
      if (!(await p.locator(".mobile[open]").count()))
        await nav.locator(":scope > summary").click();
      if (!(await nav.locator(".picker[open]").count()))
        await nav.locator(".picker summary").click();
      await nav.getByRole("button", { name, exact: true }).click();
    };
    await pick("@first_fixture");
    await p.getByRole("button", { name: "Analyze this inbox" }).click();
    await p.getByText("No matching topics yet.").waitFor();
    await p.getByLabel("Sample message").fill("STOP");
    await p.getByRole("button", { name: "Preview reply decision" }).click();
    await p.getByText("Opted out", { exact: true }).waitFor();
    await p.getByLabel("Weekly topic").fill("How to plan a workshop");
    await p.getByRole("button", { name: "Create my week · Free" }).click();
    await p.getByRole("button", { name: "Remember this plan" }).click();
    await p.getByRole("button", { name: /Create remaining templates/ }).click();
    await p
      .getByRole("heading", { name: "7 of 7 drafted" })
      .waitFor({ timeout: 20000 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.reload({ waitUntil: "networkidle" });
    await p.getByRole("heading", { name: "7 of 7 drafted" }).waitFor();
    await pick("@second_fixture");
    await p.getByText(/Creative director · @second_fixture/).waitFor();
    assert.equal(await p.getByLabel("Weekly topic").inputValue(), "");
    await pick("@first_fixture");
    await p.getByRole("heading", { name: "7 of 7 drafted" }).waitFor();
    await p
      .getByRole("link", { name: /Review draft/ })
      .first()
      .click();
    await p.getByText("Repurpose for seven channels").click();
    const layouts = p
      .locator("details[open]")
      .filter({ hasText: "Repurpose for seven channels" });
    await layouts.locator("textarea").first().waitFor({ timeout: 3000 });
    assert.equal(await layouts.locator("textarea").count(), 7);
    assert.ok(
      await layouts
        .locator("label")
        .filter({ hasText: "LinkedIn" })
        .locator("textarea")
        .inputValue(),
    );
    console.log(
      "Mobile weekly planning, seven template saves, recovery and repurposing passed",
    );
  } finally {
    await p.close();
  }
}
