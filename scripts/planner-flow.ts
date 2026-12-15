import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { Page } from "playwright-core";
import type { Client } from "pg";

export async function plannerFlow(
  page: Page,
  origin: string,
  root: Client,
  workspace: string,
) {
  await page.context().clearCookies({ name: /^ig-/ });
  await root.query(
    `insert into content_pieces(workspace_id,kind,intent,title,data,scheduled_for,updated_at)
 select $1,'carousel','Grow','Calendar fixture '||n,'{"platform":"Instagram"}',
 case when n<=251 then '2099-10-02T10:00:00Z'::timestamptz + n*interval '1 hour' end,
 case when n<=251 then '2000-01-01'::timestamptz else now() end
 from generate_series(1,751)n`,
    [workspace],
  );
  page.setDefaultTimeout(18000);
  await page.setViewportSize({ width: 390, height: 844 });
  let requests = 0;
  await page.route("**/planner**", (route) => {
    const r = route.request();
    if (r.method() === "POST" && r.headers()["next-action"] && ++requests === 2)
      return route.fulfill({ status: 503, body: "Test outage" });
    return route.continue();
  });
  await page.goto(origin + "/planner?date=2099-10-02");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  if (await button("Skip guide").isVisible())
    await button("Skip guide").click();
  await button("Retry schedule").waitFor();
  assert.equal(await button("Export month (.ics)").count(), 0);
  await button("Retry schedule").click();
  const agenda = page.getByRole("region", { name: "Monthly agenda" });
  await agenda.waitFor();
  assert.equal(await agenda.locator("article").count(), 251);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button("Export month (.ics)").click(),
  ]);
  const text = await readFile(await download.path(), "utf8");
  assert.equal(text.match(/BEGIN:VEVENT/g)?.length, 251);
  assert.equal(new Set(text.match(/^UID:.+$/gm)).size, 251);
  await page.locator('#plan-post input[type="time"]').fill("11:00");
  await button("Plan anyway").waitFor();
  await button("Try 2099-10-02 at 11:15").click();
  await button("Plan post").click();
  await button("Unschedule").waitFor();
  await page.getByText("252 posts shown", { exact: false }).waitFor();
  await button("Next month").click();
  await page.getByText("No posts planned this month").waitFor();
  await button("Previous month").click();
  await page.getByText("252 posts shown", { exact: false }).waitFor();
  console.log(
    "Large planner recovery, full export, scheduling and month navigation passed",
  );
}
