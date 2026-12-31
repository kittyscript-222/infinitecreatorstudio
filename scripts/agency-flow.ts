import { execFileSync } from "node:child_process";
import { scopedDb } from "../lib/db/scoped";
import { sql } from "drizzle-orm";
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import type { Client } from "pg";

export async function agencyFlow(
  page: Page,
  origin: string,
  root: Client,
  workspace: string,
) {
  page.setDefaultTimeout(12000);
  const url = origin + "/agency";
  const {
    rows: [profile],
  } = await root.query(
    "select id from instagram_accounts where workspace_id=$1 and handle='first_fixture'",
    [workspace],
  );
  const download =
    origin +
    "/agency/calendar?" +
    new URLSearchParams({ workspace, profile: profile.id });
  assert.equal((await page.request.get(download)).status(), 403);
  await root.query(
    "insert into accounts_billing(workspace_id,subscription,plan,status,valid_until) values($1,$2,'ELITE_MONTH','active',now()+interval '1 day') on conflict(workspace_id) do update set subscription=excluded.subscription,plan=excluded.plan,status=excluded.status,valid_until=excluded.valid_until",
    [workspace, "sub_" + workspace],
  );
  await root.query(
    `insert into content_pieces(workspace_id,kind,intent,title,data,scheduled_for)
 select workspace_id,'carousel','Grow',handle||n,jsonb_build_object('platform','Instagram','brandId',id::text),now()+interval '1 day'
 from instagram_accounts cross join generate_series(1,2)n where workspace_id=$1`,
    [workspace],
  );
  const owner = await root.query(
    "select created_by from workspaces where id=$1",
    [workspace],
  );
  await scopedDb(owner.rows[0].created_by, workspace).run(async (tx) => {
    for (const state of ["review", "approved"])
      await tx.execute(
        sql`update content_pieces set review=${state} where workspace_id=${workspace} and title in ('first_fixture1','second_fixture1')`,
      );
  });
  await page.goto(url, { waitUntil: "networkidle" });
  const skip = page.getByRole("button", { name: "Skip guide" });
  if (await skip.isVisible()) await skip.click();
  const first = page
    .locator("form")
    .filter({ has: page.getByRole("heading", { name: "@first_fixture" }) });
  await first.getByText(/planned/).waitFor();
  for (const width of [1280, 320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.CREATOR_SHOTS)
      await page.screenshot({ path: "/tmp/agency-" + width + ".png" });
  }
  const res = await page.request.get(download);
  assert.equal(res.status(), 200);
  const csv = await res.text();
  assert.match(csv, /first_fixture1/);
  assert.doesNotMatch(csv, /second_fixture|first_fixture2/);
  await page.getByText(/New client campaign/).click();
  const brief = page
    .locator("form")
    .filter({ has: page.locator('select[name="profile"]') });
  await brief.locator('select[name="profile"]').selectOption(profile.id);
  await brief.locator('[name="topic"]').fill("Greenhouse planting");
  await brief.locator('[name="goal"]').fill("Help first-time gardeners");
  await brief
    .locator('[name="notes"]')
    .fill("The last frost arrived in April.");
  await brief.locator('[name="start"]').fill("2027-05-03");
  await brief.getByRole("button", { name: "Build campaign briefs" }).click();
  await page.waitForURL(origin + "/week?campaign=*");
  await page.getByRole("button", { name: "Open client campaign" }).click();
  await page.getByText(/Campaigns · Greenhouse planting/).waitFor();
  await page.goto(origin + "/content?view=table", { waitUntil: "networkidle" });
  await page.getByLabel("Select current page").check();
  const pendingDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export selected CSV/ }).click();
  assert.equal(
    (await pendingDownload).suggestedFilename(),
    "studio-content.csv",
  );
  await page.goto(origin + "/director", { waitUntil: "networkidle" });
  await page
    .getByRole("heading", { name: "Content Director", exact: true })
    .waitFor();
  const lab = page.locator("#lab");
  const tools = page.getByRole("navigation", {
    name: "Content Director tools",
  });
  const openTool = async (name: string) => {
    const link = tools.getByRole("link", { name, exact: true });
    await link.click();
    await page.locator((await link.getAttribute("href"))!).waitFor();
    assert.equal(await link.getAttribute("aria-current"), "location");
  };
  for (const width of [1440, 1024, 320, 390]) {
    await page.setViewportSize({ width, height: 950 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.DIRECTOR_SHOTS)
      await page.screenshot({
        path: ".local/director-" + width + ".png",
        fullPage: true,
      });
  }
  assert.equal(await lab.getByRole("textbox").count(), 0);
  const firstCard = lab.getByRole("article").first();
  const days = lab
    .getByRole("group", { name: "Seven-day plan" })
    .getByRole("button");
  assert.equal(await days.count(), 7);
  const keep = lab.getByRole("button", { name: "Keep for this day" });
  const unpin = lab.getByRole("button", { name: "Unpin idea" });
  const initial = await firstCard.getByRole("heading").innerText();
  await keep.click();
  await unpin.waitFor();
  await page.reload({ waitUntil: "networkidle" });
  await unpin.waitFor();
  assert.equal(await firstCard.getByRole("heading").innerText(), initial);
  await unpin.click();
  await keep.waitFor();
  await lab.getByRole("button", { name: "Skip idea" }).click();
  const restore = lab.getByRole("button", { name: "Undo last skip" });
  await restore.waitFor();
  assert.notEqual(await firstCard.getByRole("heading").innerText(), initial);
  await restore.click();
  await restore.waitFor({ state: "hidden" });
  await lab.getByRole("button", { name: "More ideas" }).click();
  const original = await firstCard.getByRole("heading").innerText();
  await lab.getByRole("button", { name: "More ideas" }).click();
  const nextIdea = await firstCard.getByRole("heading").innerText();
  assert.notEqual(original, nextIdea);
  await page.getByText("How to use Content Director", { exact: true }).click();
  await page.getByRole("button", { name: /Title tests/ }).click();
  await page.locator("#experiments").waitFor();
  await page.goBack();
  await lab.waitFor();
  await openTool("Brand Brain");
  await openTool("Post ideas");
  assert.equal(await firstCard.getByRole("heading").innerText(), nextIdea);
  await lab.getByRole("button", { name: "Back to plan" }).click();
  const paid = lab.getByLabel(/Write with Claude/);
  if (await paid.isVisible()) await paid.uncheck();
  await firstCard.getByRole("button", { name: "Create carousel" }).click();
  await page.waitForURL(/carousels\/[0-9a-f-]+$/);
  const picker = page.getByRole("region", { name: "Choose a hook" });
  const hooks = picker.getByRole("button");
  await hooks.first().waitFor();
  assert.equal(await hooks.count(), 3);
  if (process.env.DIRECTOR_SHOTS)
    await page.screenshot({ path: ".local/director-picker.png" });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const firstSlide = page.locator("#draft-line-0");
  const body = await page.locator("#draft-line-1").inputValue();
  const originalLine = await firstSlide.inputValue();
  await hooks.nth(1).click();
  const alternative = await firstSlide.inputValue();
  assert.notEqual(alternative, originalLine);
  assert.equal(await page.locator("#draft-line-1").inputValue(), body);
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await page.getByText(/Saved · v2$/).waitFor();
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await hooks.nth(1).getAttribute("aria-pressed"), "true");
  assert.equal(await firstSlide.inputValue(), alternative);
  await hooks.first().click();
  assert.equal(await firstSlide.inputValue(), originalLine);
  await firstSlide.fill("I moved the lamp three feet.");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await page.getByText(/Saved · v3$/).waitFor();
  const saved = await root.query(
    "select data from content_pieces where id=$1 and workspace_id=$2",
    [new URL(page.url()).pathname.split("/").at(-1), workspace],
  );
  assert.match(saved.rows[0].data.director.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(
    (
      await page
        .locator('a[href^="/planner?piece="]')
        .first()
        .getAttribute("href")
    )?.includes("date=" + saved.rows[0].data.director.date),
  );
  assert.equal(saved.rows[0].data.lines[0], "I moved the lamp three feet.");
  await page.getByText("Before you post · Forecast").click();
  await page
    .getByLabel("Alternative opening", { exact: true })
    .fill("A different lamp changed this room.");
  await page.getByRole("button", { name: "Check post potential" }).click();
  await page.getByText(/Building your baseline/).waitFor();
  await page.getByText("Compare openings for reader fit").click();
  await page
    .getByText("A different lamp changed this room.", { exact: true })
    .waitFor();
  const fixtures = await root.query(
    `insert into post_results(workspace_id,title,platform,format,intent,published,updated_at,reach,likes,saves,shares,comments,external)
 select $1,'I moved the lamp '||n,'Instagram','Carousel','Grow',now()-n*interval '3 days',now()-(n*3-2)*interval '1 day',1000,10,7,2,1,
 'recorded:'||(case when n<=9 then $2::text else 'another-profile' end)||':forecast:'||n from generate_series(1,21)n returning id`,
    [workspace, saved.rows[0].data.brandId ?? "workspace"],
  );
  await root.query("update post_results set shares=150 where id=$1", [
    fixtures.rows[0].id,
  ]);
  const director = await page.context().newPage();
  try {
    await director.goto(origin + "/director#results", {
      waitUntil: "networkidle",
    });
    await director.locator("#results").waitFor();
    await director
      .getByRole("navigation", { name: "Content Director tools" })
      .getByRole("link", { name: "Post ideas" })
      .click();
    const editor = director.locator("#lab");
    await editor
      .getByRole("button", { name: /, Draft,/ })
      .first()
      .click();
    await editor.getByRole("link", { name: "Open draft" }).waitFor();
    await editor.getByRole("button", { name: "More ideas" }).click();
    await editor.getByText("Follow-up", { exact: true }).first().waitFor();
    const chosen = fixtures.rows[0].id;
    assert.equal(await editor.getByText(/I moved the lamp 1[0-9]/).count(), 0);
    await editor
      .getByRole("link", { name: "Review post outcomes" })
      .first()
      .click();
    await director.waitForURL(/director\?post=.*#results$/);
    await director.locator("#results").waitFor();
    assert.equal(
      await director.locator("#results select").inputValue(),
      chosen,
    );
    console.log(
      "Director ideas, three hook choices, saved selections and post outcomes passed",
    );
  } finally {
    await director.close();
  }
  await root.query("update post_results set shares=2 where id=$1", [
    fixtures.rows[0].id,
  ]);
  await page.getByLabel("Forecast goal").selectOption("Saves");
  await page.getByRole("button", { name: "Refresh forecast" }).click();
  await page.getByText(/Middle half of 9 posts/).waitFor();
  await page.getByText("Historical median only").waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await root.query(
    "delete from post_results where workspace_id=$1 and id=any($2::uuid[])",
    [workspace, fixtures.rows.map((r) => r.id)],
  );
  const trained = await root.query(
    `insert into post_results(workspace_id,title,platform,format,intent,published,updated_at,reach,likes,saves,shares,comments,external)
 select $1,case when n%2=0 then 'I moved the lamp three feet.' else 'Selecting an outdoor backdrop' end,'Instagram','Carousel','Grow',now()-n*interval '3 days',now()-(n*3-2)*interval '1 day',1000,10,case when n%2=0 then 5 else 80 end,2,1,
 'recorded:'||$2::text||':forecast:'||n from generate_series(1,60)n returning id`,
    [workspace, saved.rows[0].data.brandId ?? "workspace"],
  );
  await page
    .getByLabel("Alternative opening", { exact: true })
    .fill("Selecting an outdoor backdrop");
  await page.getByRole("button", { name: "Check post potential" }).click();
  await page.getByText("Estimated rate for this opening").waitFor();
  await page.getByText("Leading alternative", { exact: true }).waitFor();
  await page.getByText("Replay recent predictions").click();
  await page.getByText(/Median absolute error/).waitFor();
  const metrics = page.getByRole("group", {
    name: "Compare goals per 1,000 reached",
  });
  await metrics.getByRole("button", { name: /Shares/ }).click();
  await page.getByText("Historical median only").waitFor();
  await metrics.getByRole("button", { name: /Saves/ }).click();
  await page.getByText("Leading alternative", { exact: true }).waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.getByRole("button", { name: "Use this opening" }).first().click();
  assert.equal(
    await page.locator("#draft-line-0").inputValue(),
    "Selecting an outdoor backdrop",
  );
  await page.getByText(/draft or comparison changed/).waitFor();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await root.query(
    "delete from post_results where workspace_id=$1 and id=any($2::uuid[])",
    [workspace, trained.rows.map((r) => r.id)],
  );
  await page.getByText("Before you post · Forecast").click();
  await page.getByText("Find and replace", { exact: true }).click();
  await page.getByLabel("Find exact text").fill("lamp");
  await page.getByLabel("Replace with", { exact: true }).fill("camera");
  await page.getByRole("button", { name: /Replace [0-9]+ match/ }).click();
  const hook = page.locator("#draft-line-0");
  assert.equal(await hook.inputValue(), "I moved the camera three feet.");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.equal(await hook.inputValue(), "I moved the lamp three feet.");
  const longLine = Array(3)
    .fill("The first thing I noticed was how quiet the room felt.")
    .join(" ");
  await page.locator("#draft-line-1").fill(longLine);
  await page.getByText(/^Slide readability ·/).click();
  await page.getByRole("button", { name: "Split slide 2 here" }).click();
  assert.equal(
    [
      await page.locator("#draft-line-1").inputValue(),
      await page.locator("#draft-line-2").inputValue(),
    ].join(" "),
    longLine,
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.goto(origin + "/director", { waitUntil: "networkidle" });
  await lab.getByRole("button", { name: "More ideas" }).click();
  await paid.check();
  // Account offers and saved ideas can rank before the Claude fixture.
  const example = lab
    .getByRole("article")
    .filter({ hasText: "Better phone videos with one window" });
  const more = lab.getByRole("button", { name: "More ideas", exact: true });
  while (!(await example.count()) && (await more.count())) await more.click();
  assert.equal(await example.count(), 1);
  await example.getByRole("button", { name: /Write reel script/ }).click();
  await page.waitForURL(/reels\/[0-9a-f-]+$/);
  await hooks.first().waitFor();
  assert.equal(await hooks.count(), 3);
  const reelHook = await firstSlide.inputValue();
  assert.equal(reelHook, "One window can change the whole shot.");
  await hooks.last().click();
  assert.notEqual(await firstSlide.inputValue(), reelHook);
  assert.ok(
    (await page.locator('textarea[maxlength="1600"]').inputValue()).startsWith(
      await firstSlide.inputValue(),
    ),
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.equal(await firstSlide.inputValue(), reelHook);
  await page.getByText(/^Delivery ·/).click();
  await page
    .getByRole("button", { name: "Time my delivery", exact: true })
    .click();
  const reader = page.getByRole("dialog", { name: "Time my delivery" });
  await reader.getByRole("button", { name: "Start timing" }).click();
  await reader.getByRole("button", { name: "Back to writing" }).click();
  if (process.env.TEST_REAL_READING) {
    await page
      .getByRole("button", { name: "Time my delivery", exact: true })
      .click();
    await reader.getByRole("button", { name: "Start timing" }).click();
    for (let i = 0; i < 5; i++) {
      await page.waitForTimeout(3200);
      await reader
        .getByRole("button", { name: i === 4 ? "Finish timing" : "Next cue" })
        .click();
    }
    const take = page.getByRole("button", { name: /Apply [0-9]+s take/ });
    const seconds = (await take.innerText()).match(/[0-9]+/)![0];
    await take.click();
    assert.equal(
      await page.getByLabel("Length in seconds").inputValue(),
      seconds,
    );
    await page.getByRole("button", { name: "Undo", exact: true }).click();
  }
  await page.getByRole("button", { name: /Balance timing within/ }).click();
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await page.getByText(/Saved · v2$/).waitFor();
  await page.getByText("Previous versions", { exact: true }).click();
  await page.getByText("Compare copy and timing", { exact: true }).click();
  await page.getByRole("button", { name: "Restore timing only" }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.goto(origin + "/director", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Assistant", exact: true }).click();
  const assistant = page.getByRole("dialog", { name: "Studio assistant" });
  await assistant.getByRole("button", { name: "Plan my day" }).click();
  await assistant
    .getByText(/Estimated time for up to three priorities/)
    .waitFor();
  assert.ok(
    await assistant.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  await assistant
    .getByRole("button", { name: "Engagement", exact: true })
    .click();
  await assistant.getByText(/Median interactions per reach/).waitFor();
  await assistant
    .getByRole("button", { name: "Calendar", exact: true })
    .click();
  await assistant.getByText("Next seven days").waitFor();
  assert.equal(await assistant.locator('a[href^="/planner?date="]').count(), 7);
  await assistant.getByRole("button", { name: "Hook experiments" }).click();
  await assistant.getByText("Opening experiments", { exact: true }).waitFor();
  await assistant.getByRole("button", { name: "Recording campaign" }).click();
  await assistant
    .getByText("One recording, several formats", { exact: true })
    .waitFor();
  await assistant.getByRole("button", { name: "Clients", exact: true }).click();
  await assistant.getByText("Client priorities").waitFor();
  await assistant.getByRole("button", { name: "Close dialog" }).click();
  await openTool("Creative DNA");
  await page
    .getByText("Is personalization helping?", { exact: true })
    .waitFor();
  const dnaSize = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 840 });
  await page
    .getByLabel("Opening A", { exact: true })
    .fill("What would you keep?");
  await page.getByLabel("Opening B", { exact: true }).fill("Keep the details.");
  await page.getByRole("button", { name: "I prefer A", exact: true }).click();
  await page.getByText("Preference saved.", { exact: true }).waitFor();
  await page.getByText(/Reject an opening · 0/).click();
  await page.getByLabel("Opening to avoid").fill("A private line");
  await page.getByRole("button", { name: "Remember rejection" }).click();
  await page.getByText("Rejection saved.", { exact: true }).waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  // No screenshot or artificial pause between successive saves.
  const personalize = page.getByLabel("Use Creative DNA for new AI posts");
  const waitForSetting = async (enabled: boolean) => {
    const message = enabled ? "Creative DNA enabled." : "Creative DNA paused.";
    const result = page.locator('[role="status"]:visible').filter({
      hasText:
        /Creative DNA (enabled|paused)|Settings or access changed|Check your entries|Account changed|Couldn’t confirm/,
    });
    await result.waitFor();
    assert.equal(await result.textContent(), message);
    assert.equal(await personalize.isChecked(), enabled);
  };
  await personalize.check();
  await waitForSetting(true);
  await personalize.uncheck();
  await waitForSetting(false);
  await personalize.check();
  await waitForSetting(true);
  await page.reload({ waitUntil: "networkidle" });
  assert.ok(
    await page.getByLabel("Use Creative DNA for new AI posts").isChecked(),
  );
  await page.getByText(/Reject an opening · 1/).waitFor();
  await page.getByText("Saved version 5", { exact: true }).waitFor();
  await page.getByText(/Review your choices · 1/).waitFor();
  if (process.env.DIRECTOR_SHOTS)
    await page.screenshot({ path: ".local/dna-mobile.png", fullPage: true });
  await page.locator("#dna").getByRole("button", { name: "Carousels" }).click();
  await page.getByText(/Reject an opening · 0/).waitFor();
  await page.getByLabel("Reference name").fill("A favorite deck");
  await page
    .getByLabel("Reference text")
    .fill("Where did you start?\nTake one small step today.");
  await page
    .getByRole("button", { name: "Save reference", exact: true })
    .click();
  await page.getByText("Reference saved.", { exact: true }).waitFor();
  await page.getByText(/A favorite deck ·/).waitFor();
  if (dnaSize) await page.setViewportSize(dnaSize);
  await openTool("Quality");
  await page
    .getByText("How much editing did you need?", { exact: true })
    .waitFor();
  await page.getByLabel("Blocked phrases").fill("instant miracle");
  await page.getByLabel("Test opening").fill("An INSTANT-miracle");
  await page
    .getByText(/Remove “instant miracle”/)
    .first()
    .waitFor();
  await page.getByRole("button", { name: "Save writing rules" }).click();
  await page.getByText("Saved version 1").waitFor();
  await page.reload({ waitUntil: "networkidle" });
  await page
    .getByText("How much editing did you need?", { exact: true })
    .waitFor();
  assert.equal(
    await page.getByLabel("Blocked phrases").inputValue(),
    "instant miracle",
  );
  const previousSize = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 840 });
  await page.getByLabel("Test caption").fill("An Instant MIRACLE");
  await page
    .getByText(/Remove “instant miracle”/)
    .first()
    .waitFor();
  if (process.env.DIRECTOR_SHOTS)
    await page.screenshot({ path: ".local/rules-mobile.png" });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  if (previousSize) await page.setViewportSize(previousSize);
  await openTool("Brand Brain");
  const stories = page.locator('textarea[name="stories"]');
  const preference = page.locator('textarea[name="styleNotes"]');
  const auto = page.locator('input[name="autoOpenings"]');
  assert.equal(await auto.isChecked(), false);
  await auto.check();
  await page.locator('input[name="adaptCopy"]').check();
  await preference.fill("Lead with a concrete example.");
  await stories.fill("Growing my first garden");
  await page.getByRole("button", { name: "Save Brand Brain" }).click();
  await page.locator("#brain").getByRole("status").waitFor();
  await page.reload({ waitUntil: "networkidle" });
  assert.ok(await auto.isChecked());
  assert.equal(await preference.inputValue(), "Lead with a concrete example.");
  assert.equal(await stories.inputValue(), "Growing my first garden");
  assert.ok(await page.locator('input[name="adaptCopy"]').isChecked());
  await page.getByText(/Brand library · 0/).click();
  await page.getByText("Add an excerpt", { exact: true }).click();
  await page.getByLabel("Source name").fill("Vegetable garden guide");
  await page.getByLabel(/Import plain text/).setInputFiles({
    name: "soil.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "Start your vegetable garden by testing soil moisture.",
    ),
  });
  await page.getByLabel(/Allow matching passages/).check();
  await page.getByRole("button", { name: "Add source" }).click();
  await page.getByText(/Brand library · 1/).waitFor();
  await page.getByLabel("Preview matches for a topic").fill("vegetable garden");
  await page
    .getByText("Start your vegetable garden by testing soil moisture.", {
      exact: true,
    })
    .filter({ visible: true })
    .waitFor();
  await page.reload({ waitUntil: "networkidle" });
  await page.getByText(/Brand library · 1/).click();
  await page.getByText(/Vegetable garden guide · Post · Approved/).waitFor();
  await openTool("Client margin");
  for (const [field, value] of Object.entries({
    fee: "1000",
    hours: "5",
    hourly: "60",
    expenses: "100",
  }))
    await page.locator('#margin input[name="' + field + '"]').fill(value);
  await page.getByRole("button", { name: "Save monthly costs" }).click();
  await page.getByText(/600.00 profit/).waitFor();
  await openTool("Watchlist");
  for (const [field, value] of Object.entries({
    creator: "Example",
    title: "Plan a vegetable garden",
    url: "https://www.instagram.com/p/sample/",
    views: "300",
    baseline: "100",
  }))
    await page.locator('#watch input[name="' + field + '"]').fill(value);
  await page.getByRole("button", { name: "Save comparison" }).click();
  await page.getByText(/3.00× baseline/).waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.getByRole("link", { name: /Develop an original angle/ }).click();
  await page.waitForURL(origin + "/week?watch=*");
  await page
    .getByText(/Plan a vegetable garden/)
    .first()
    .waitFor();
  await page
    .getByLabel("Your angle", { exact: true })
    .fill("What survived our first frost");
  const acceptPlan = (dialog: import("playwright-core").Dialog) =>
    void dialog.accept();
  page.once("dialog", acceptPlan);
  await page
    .getByRole("button", { name: "Plan seven posts · Free", exact: true })
    .click();
  await page
    .getByText(/Seven briefs ready/)
    .first()
    .waitFor();
  page.off("dialog", acceptPlan);
  await page.goto(url);
  await first.getByRole("button", { name: "Calendar", exact: true }).click();
  await page.waitForURL(origin + "/planner**");
  const report =
    origin +
    "/agency/report?" +
    new URLSearchParams({ workspace, profile: profile.id });
  await page.goto(report);
  await page.getByRole("heading", { name: "@first_fixture" }).waitFor();
  const inserted = await root.query(
    `insert into content_pieces(workspace_id,kind,intent,title,data) values($1,'reel','Grow','Private review test',$2::jsonb) returning id`,
    [
      workspace,
      JSON.stringify({
        brandId: profile.id,
        platform: "Instagram",
        lines: ["A fresh start", "Test line"],
        caption: "Review me",
        reader: "Hidden audience notes",
      }),
    ],
  );
  const piece = inserted.rows[0].id;
  await scopedDb(owner.rows[0].created_by, workspace).run(async (tx) => {
    await tx.execute(
      sql`update content_pieces set review='review' where id=${piece}`,
    );
  });
  await page.goto(origin + "/review?item=" + piece);
  await page.getByText("Client review link", { exact: true }).click();
  const link = await page.getByLabel("Copy private link").inputValue();
  const guest = await page
    .context()
    .browser()!
    .newPage({ viewport: { width: 375, height: 812 } });
  try {
    guest.setDefaultTimeout(12000);
    await guest.goto(link);
    await guest.getByText("Test line").waitFor();
    assert.ok(!(await guest.content()).includes("Hidden audience notes"));
    await guest.getByLabel("Feedback").fill("Please shorten the closing line");
    await guest.getByRole("button", { name: "Request changes" }).click();
    await guest.getByText(/Feedback received/).waitFor();
    await guest.reload();
    await guest.getByText(/This link is unavailable/).waitFor();
  } finally {
    await guest.close();
  }
  await page.reload();
  await page.getByText(/Please shorten the closing line/).waitFor();
  await root.query(
    "update accounts_billing set status='canceled' where workspace_id=$1",
    [workspace],
  );
  assert.equal((await page.request.get(download)).status(), 403);
  await page.goto(url);
  await page.getByText("Single profile preview").waitFor();
  assert.equal(await page.locator('input[name="profile"]').count(), 1);
  assert.equal(
    await page.locator('input[name="profile"]').inputValue(),
    profile.id,
  );
  await page.goto(origin + "/reels#quick-cut", { waitUntil: "networkidle" });
  const footage = execFileSync(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=blue:size=160x90:rate=5",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440",
      "-t",
      "62",
      "-c:v",
      "libx264",
      "-c:a",
      "aac",
      "-movflags",
      "frag_keyframe+empty_moov",
      "-f",
      "mp4",
      "pipe:1",
    ],
    { maxBuffer: 4 * 1024 * 1024 },
  );
  await page.getByRole("button", { name: "Advanced editing" }).click();
  await page.getByLabel("Select footage").setInputFiles({
    name: "talk.mp4",
    mimeType: "video/mp4",
    buffer: footage,
  });
  const gallery = page.getByRole("region", { name: "Reel picks" });
  const findClips = page.getByRole("button", {
    name: "Find clips in this recording",
  });
  await findClips.waitFor({ timeout: 30000 });
  if (await gallery.count())
    throw Error("Reel picks started before being requested");
  await findClips.click();
  await gallery.locator("video").nth(1).waitFor({ timeout: 120000 });
  await gallery.getByText(/Improve picks with captions/).click();
  const subs = Array.from({ length: 12 }, (_, i) =>
    [
      i + 1,
      "00:00:" +
        String(i * 5).padStart(2, "0") +
        ",000 --> 00:00:" +
        String(i * 5 + 4).padStart(2, "0") +
        ",500",
      "Lesson " + (i + 1) + " from our garden. Plant after frost.",
    ].join("\n"),
  ).join("\n\n");
  await gallery.locator('input[accept=".srt,.vtt"]').setInputFiles({
    name: "talk.srt",
    mimeType: "text/plain",
    buffer: Buffer.from(subs),
  });
  await gallery.getByText(/Repurpose Studio ·/).click();
  await gallery.getByText(/Build a campaign from captions/).click();
  await gallery.getByRole("button", { name: /Load readers/ }).click();
  await gallery.getByText("Refresh guidance", { exact: true }).waitFor();
  await gallery.getByLabel("First draft date").fill("2029-01-05");
  await gallery.getByRole("button", { name: "Create campaign drafts" }).click();
  await gallery
    .getByText(/2029-01-05 · Reel/)
    .first()
    .click();
  await gallery
    .getByRole("button", { name: "Check voice and claims" })
    .first()
    .click();
  await gallery
    .getByText(
      /Shorten the opening|No common wording flags|Writing checklist|Consider ending|Repeated line/,
    )
    .first()
    .waitFor();
  const approval = gallery.getByLabel("Approve for export").first();
  await approval.check();
  await gallery
    .getByRole("textbox", { name: "Draft 1", exact: true })
    .fill("An edited opening. Try this.");
  assert.equal(await approval.isChecked(), false);
  await gallery.getByLabel("Find a draft").fill("edited opening");
  await gallery.getByText(/1 match · Jump/).waitFor();
  await gallery.getByLabel("Find a draft").fill("");
  await gallery.getByRole("button", { name: "Save device copy" }).click();
  await gallery.getByText(/Device copy saved/).waitFor();
  await gallery
    .getByRole("textbox", { name: "Draft 1", exact: true })
    .fill("Replacement");
  page.once("dialog", (dialog) => dialog.accept());
  await gallery.getByRole("button", { name: "Resume campaign" }).click();
  await gallery.getByText(/Restored text and timing/).waitFor();
  assert.equal(
    await gallery
      .getByRole("textbox", { name: "Draft 1", exact: true })
      .inputValue(),
    "An edited opening. Try this.",
  );
  await approval.check();
  const archive = page.waitForEvent("download");
  await gallery.getByRole("button", { name: /Export approved drafts/ }).click();
  assert.equal((await archive).suggestedFilename(), "campaign-drafts.zip");
  page.once("dialog", (dialog) => dialog.accept());
  await gallery.getByRole("button", { name: /Build full campaign/ }).click();
  await gallery
    .getByText(/Nothing has been sent or scheduled/)
    .first()
    .waitFor();
  await gallery.getByRole("button", { name: /^Reel · [0-9]+$/ }).click();
  assert.equal(
    await gallery
      .getByRole("button", { name: /Export approved drafts/ })
      .isDisabled(),
    true,
  );
  console.log(
    "Recording campaign, voice review, recovery and approval export passed",
  );
  console.log(
    "Agency roster, mobile controls, profile handoff, subscription expiry and isolated calendar export passed",
  );
}
