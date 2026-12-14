import type { Page } from "playwright-core";
import { readFile } from "node:fs/promises";
import { unzipSync } from "fflate";
import sharp from "sharp";
import assert from "node:assert/strict";
import { rgbSize } from "../lib/canvas-background";

export async function backgroundFlow(
  editor: Page,
  library: Page,
  origin: string,
) {
  const button = (page: Page, name: string) =>
    page.getByRole("button", { name, exact: true });
  const caption = editor.getByRole("textbox", { name: "Caption", exact: true });
  await library.goto(origin + "/library", { waitUntil: "networkidle" });
  await library.setViewportSize({ width: 375, height: 812 });
  const source = await sharp({
    create: { width: 200, height: 100, channels: 3, background: "#3060ff" },
  })
    .composite([
      {
        input: {
          create: {
            width: 100,
            height: 100,
            channels: 3,
            background: "#ee1122",
          },
        },
        left: 0,
        top: 0,
      },
    ])
    .png()
    .toBuffer();
  const attempts: string[] = [];
  await library.route(origin + "/api/images/canvas", async (route) => {
    const req = route.request();
    const colors = req.postDataBuffer()!;
    assert.equal(colors.length, rgbSize);
    assert.ok(colors[0] > 220 && colors[2] < 60);
    assert.ok(!colors.includes(source));
    assert.doesNotMatch(JSON.stringify(req.headers()), /original-name/);
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    attempts.push((await response.json()).id);
    // The first save succeeded, but its reply was lost.
    if (attempts.length === 1) return route.abort("connectionfailed");
    return route.fulfill({ response });
  });
  const file = library.getByLabel(/Choose a photo/);
  await file.setInputFiles({
    name: "original-name.png",
    mimeType: "image/png",
    buffer: source,
  });
  await library.getByLabel("Photo name").fill("Studio sunset");
  await library.getByLabel("Horizontal position").press("Home");
  await library.getByLabel("Folder", { exact: true }).fill("Gallery");
  assert.equal(
    await library.evaluate(() => document.documentElement.scrollWidth),
    375,
  );
  await library.setViewportSize({ width: 1280, height: 845 });
  assert.equal(attempts.length, 0);
  await button(library, "Save to workspace").click();
  await library.getByText(/Save interrupted/).waitFor();
  await button(library, "Save to workspace").click();
  await library.getByRole("img", { name: "Studio sunset" }).waitFor();
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0], attempts[1]);
  assert.equal(
    await library.getByRole("img", { name: "Studio sunset" }).count(),
    1,
  );
  const url = origin + "/api/images/" + attempts[0];
  const read = await library.request.get(url);
  assert.equal(read.headers()["content-type"], "image/webp");
  assert.match(read.headers()["cache-control"], /no-store/);
  const anonymous = await library.context().browser()!.newContext();
  try {
    const refused = await anonymous.request.get(url, { maxRedirects: 0 });
    assert.notEqual(refused.status(), 200);
  } finally {
    await anonymous.close();
  }
  await caption.fill("A photo in my draft");
  await button(editor, "Refresh photos").click();
  const select = editor.getByRole("combobox", {
    name: "Background",
    exact: true,
  });
  await select.selectOption({ label: "Studio sunset" });
  assert.equal(await caption.inputValue(), "A photo in my draft");
  await button(editor, "Save changes").click();
  await editor.getByText("Anthropic · Saved · v4", { exact: true }).waitFor();
  const [download] = await Promise.all([
    editor.waitForEvent("download"),
    button(editor, "Export PNGs").click(),
  ]);
  const slides = unzipSync(await readFile(await download.path()));
  const [red, , blue] = await sharp(slides["slide-01.png"])
    .extract({ left: 12, top: 12, width: 1, height: 1 })
    .raw()
    .toBuffer();
  assert.ok(
    red > 50 && blue < 30,
    "The exported slide should show the red side of the photo",
  );
  await library.getByText("Remove", { exact: true }).click();
  const [removed] = await Promise.all([
    library.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname === "/api/images/remove",
    ),
    button(library, "Confirm removal").click(),
  ]);
  assert.equal(removed.status(), 303);
  await library.getByText("No images yet").waitFor();
  assert.equal(await library.getByText(/Saved Studio sunset/).count(), 0);
  assert.equal((await library.request.get(url)).status(), 404);
  console.log(
    "Verified private crop, retry, access, unsaved text, PNG export and removal",
  );
}
