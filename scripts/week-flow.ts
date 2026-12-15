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
    await p.getByRole("button", { name: "Create", exact: true }).click();
    await p.getByRole("dialog").getByText("Upload footage").waitFor();
    await p.keyboard.press("Escape");
    await pick("@first_fixture");
    await p.getByRole("button", { name: "Analyze this inbox" }).click();
    await p.getByText("No matching topics yet.").waitFor();
    await p.getByLabel("Sample message").fill("STOP");
    await p.getByRole("button", { name: "Preview reply decision" }).click();
    await p.getByText("Opted out", { exact: true }).waitFor();
    await p.getByLabel("Weekly topic").fill("How to plan a workshop");
    await p.getByLabel("Posts per week").selectOption("3");
    await p.getByRole("button", { name: /Plan my next 30 days/ }).click();
    await p.getByRole("heading", { name: "0 of 13 drafted" }).waitFor();
    assert.equal(await p.getByLabel("Target date").count(), 13);
    if (process.env.CREATOR_SHOTS)
      await p.locator("#director").screenshot({ path: "/tmp/director.png" });
    p.once("dialog", (d) => d.accept());
    await p
      .getByRole("button", { name: "Rebuild seven briefs · Free" })
      .click();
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
    await p
      .getByRole("button", { name: "Review campaign", exact: true })
      .click();
    await p.getByLabel("Copy to include").selectOption("Email");
    const downloaded = p.waitForEvent("download");
    await p.getByRole("button", { name: "Download campaign copy" }).click();
    const file = await downloaded;
    assert.equal(file.suggestedFilename(), "campaign-copy.txt");
    const text = await (
      await import("node:fs/promises")
    ).readFile(await file.path(), "utf8");
    assert.equal(text.match(/Subject: /g)?.length, 7);
    assert.ok(!text.includes("YouTube Shorts"));
    assert.match(
      (await p
        .getByRole("link", { name: "Plan this draft →" })
        .first()
        .getAttribute("href")) || "",
      /planner\?piece=.+&date=\d{4}-/,
    );
    await p.getByText(/Campaigns · Save or open/).click();
    await p.getByLabel("Campaign name").fill("Workshop launch");
    await p.getByRole("button", { name: "Save campaign", exact: true }).click();
    await p.getByText(/Campaigns · Workshop launch\s+· Saved/).waitFor();
    await p.getByLabel(/Autosave this campaign/).check();
    await p
      .getByPlaceholder("Book five workshop calls")
      .fill("Start a workshop");
    await p
      .locator("summary")
      .filter({ hasText: /Workshop launch\s+· Unsaved/ })
      .waitFor();
    await p
      .locator("summary")
      .filter({ hasText: /Workshop launch\s+· Saved/ })
      .waitFor();
    await p.reload({ waitUntil: "networkidle" });
    await p.getByRole("heading", { name: "7 of 7 drafted" }).waitFor();
    await p.getByText(/Campaigns · Save or open/).click();
    p.once("dialog", (d) => d.accept());
    await p.getByLabel("Open campaign").selectOption({ index: 1 });
    assert.equal(
      await p.getByPlaceholder("Book five workshop calls").inputValue(),
      "Start a workshop",
    );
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
    await p.getByRole("link", { name: "Review & history" }).click();
    await p.waitForURL(/\/content\/[^/]+$/, { waitUntil: "networkidle" });
    await p.getByRole("button", { name: "Submit for review" }).click();
    await p.getByRole("button", { name: "Approve version" }).waitFor();
    await p.goto(origin + "/review", { waitUntil: "networkidle" });
    await p.getByRole("button", { name: "Approve version" }).click();
    await p.getByText("All caught up", { exact: true }).waitFor();
    console.log(
      "Mobile planning, cloud autosave, account switching, repurposing and approval passed",
    );
  } finally {
    await p.close();
  }
}
