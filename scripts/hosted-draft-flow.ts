import { backgroundFlow } from "./background-flow";
import assert from "node:assert/strict";
import type { BrowserContext, Page } from "playwright-core";

export async function hostedDraftFlow(context: BrowserContext, origin: string) {
  const a = await context.newPage(),
    b = await context.newPage();
  const button = (page: Page, name: string) =>
    page.getByRole("button", { name, exact: true });
  const saved = (page: Page, v: number) =>
    page.getByText("Anthropic · Saved · v" + v, { exact: true }).waitFor();
  const caption = (page: Page) =>
    page.getByRole("textbox", { name: "Caption", exact: true });
  try {
    await a.goto(origin + "/carousels", { waitUntil: "networkidle" });
    // Let the action commit, but lose its reply before the client receives it.
    let dropped = false;
    await a.route(origin + "/carousels", async (route) => {
      const req = route.request();
      if (!dropped && req.method() === "POST" && req.headers()["next-action"]) {
        dropped = true;
        const reply = await route.fetch();
        assert.ok(reply.ok());
        return route.abort("connectionfailed");
      }
      return route.continue();
    });
    await a.locator("textarea[name=topic]:visible").fill("How to film a scene");
    await a.getByLabel(/Use AI/).check();
    await button(a, "Build carousel").click();
    await button(a, "Check request").waitFor();
    assert.ok(dropped);
    await a.reload({ waitUntil: "networkidle" });
    assert.ok(await button(a, "Build carousel").isDisabled());
    await button(a, "Check request").click();
    await a.getByRole("link", { name: /Open recovered draft/ }).click();
    await saved(a, 1);
    await b.goto(origin + "/billing", { waitUntil: "networkidle" });
    await b.getByRole("heading", { name: "5 credits", exact: true }).waitFor();
    await b.goto(a.url(), { waitUntil: "networkidle" });
    await saved(b, 1);
    console.log(
      "Recovered a dropped generation reply after refresh with one charge",
    );

    const first = (page: Page) => page.locator("textarea:visible").first();
    await first(a).fill("A new first slide");
    await button(a, "Save changes").click();
    await saved(a, 2);
    await caption(b).fill("Revised caption");
    await button(b, "Save changes").click();
    await button(b, "Combine edits").click();
    assert.equal(await first(b).inputValue(), "A new first slide");
    assert.equal(await caption(b).inputValue(), "Revised caption");
    await button(b, "Save changes").click();
    await saved(b, 3);
    await caption(a).fill("A different caption");
    const dialog = a.waitForEvent("dialog").then(async (d) => {
      assert.match(d.message(), /unsaved changes/);
      await d.dismiss();
    });
    await a.getByText("← Carousels", { exact: true }).click();
    await dialog;
    assert.equal(await caption(a).inputValue(), "A different caption");
    await button(a, "Save changes").click();
    await a.getByText("Saved · Revised caption", { exact: true }).waitFor();
    await button(a, "Use saved version of these fields").click();
    await saved(a, 3);
    assert.equal(await caption(a).inputValue(), "Revised caption");
    console.log(
      "Two-tab merge, conflict review and unsaved navigation protection passed",
    );
    await backgroundFlow(a, b, origin);
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
}
