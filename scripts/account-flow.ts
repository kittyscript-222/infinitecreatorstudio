import type { BrowserContext } from "playwright-core";
import assert from "node:assert/strict";
export async function accountFlow(context: BrowserContext, origin: string) {
  const page = await context.newPage();
  try {
    await page.goto(origin + "/settings/instagram", {
      waitUntil: "networkidle",
    });
    const select = async (name: string, mobile = false) => {
      const menu = page.locator(mobile ? ".mobile" : ".rail");
      if (mobile && !(await page.locator(".mobile[open]").count()))
        await menu.locator(":scope > summary").click();
      if (!(await menu.locator(".picker[open]").count()))
        await menu.locator(".picker summary").click();
      await menu.getByRole("button", { name, exact: true }).click();
    };
    const title = (name: string) =>
      page.getByRole("heading", { name, exact: true });
    await select("@first_fixture");
    await title("@second_fixture").waitFor({ state: "hidden" });
    await title("@first_fixture").waitFor();
    await page.getByLabel("Instagram username").fill("@Personal.Example");
    await page.getByRole("button", { name: "Add manual profile" }).click();
    await title("@personal.example · Manual").waitFor();
    await page.getByText("Log a post →").click();
    await page.getByText("Instagram · @personal.example").waitFor();
    await page.locator("[name=title]").fill("Manual post fixture");
    await page.locator("[name=published]").fill("2025-01-01T14:00");
    for (const input of await page.locator("input[type=number]").all())
      await input.fill("10");
    await page.locator("form:has(input[name=title]) button").click();
    await page
      .getByText("Manual post fixture", { exact: true })
      .first()
      .waitFor();
    await page.setViewportSize({ width: 375, height: 812 });
    await select("@second_fixture", true);
    await page.getByText("Instagram · @second_fixture").waitFor();
    assert.ok(
      !(await page.getByText("Manual post fixture", { exact: true }).count()),
    );
    await page.reload({ waitUntil: "networkidle" });
    await page.getByText("Instagram · @second_fixture").waitFor();
    await select("@personal.example · Manual", true);
    await page
      .getByText("Manual post fixture", { exact: true })
      .first()
      .waitFor();
    await select("All accounts", true);
    await page
      .getByText("Instagram · @personal.example")
      .waitFor({ state: "hidden" });
    await page.setViewportSize({ width: 1280, height: 850 });
    await page.goto(origin + "/overview", { waitUntil: "networkidle" });
    await select("@first_fixture");
    await page
      .locator(".rail .picker summary")
      .getByText("@first_fixture", { exact: true })
      .waitFor();
    await select("All accounts");
    await page
      .locator(".rail .picker summary small")
      .waitFor({ state: "detached" });
    console.log(
      "Desktop and mobile Instagram switching and personal performance isolation passed",
    );
  } finally {
    await page.close();
  }
}
