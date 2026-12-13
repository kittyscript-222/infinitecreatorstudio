import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { renderBackground, canvasFields } from "../lib/workspace-image";
import { rgbSize, width, height } from "../lib/canvas-background";
import {
  canvasEnabled,
  storedUploadsDisabled,
  cleanUpload,
} from "../lib/scanner";

const key = randomUUID(),
  workspace = randomUUID();
const values = { label: "Warm light", folder: "Set 1", key };
const request = (body: Uint8Array) =>
  new Request("https://example.test/api/images/canvas", {
    method: "POST",
    body: new Uint8Array(body),
  });

test("only explicit, invited canvas deployments can save crops while original uploads stay blocked", async (t) => {
  const config = {
    STORED_UPLOADS: "canvas",
    STUDIO_ACCESS: "invite",
    STUDIO_INVITE_EMAILS: "invited@example.test",
  };
  assert.equal(canvasEnabled(config), true);
  for (const override of [
    { STORED_UPLOADS: "disabled" },
    { STORED_UPLOADS: "" },
    { STUDIO_ACCESS: "open", STUDIO_INVITE_EMAILS: "" },
    { STUDIO_INVITE_EMAILS: "invalid" },
  ])
    assert.equal(canvasEnabled({ ...config, ...override }), false);
  const old = process.env.STORED_UPLOADS;
  t.after(() => {
    if (old === undefined) delete process.env.STORED_UPLOADS;
    else process.env.STORED_UPLOADS = old;
  });
  process.env.STORED_UPLOADS = "canvas";
  assert.ok(storedUploadsDisabled());
  assert.equal(await cleanUpload(Buffer.from("upload")), false);
});
test("only bounded crop metadata and complete RGB frames are accepted", async () => {
  const headers = new Headers({
    "x-request-id": key,
    "x-label": "Warm%20light",
    "x-folder": "Set%201",
  });
  assert.deepEqual(canvasFields(headers), values);
  for (const label of ["%", " ", "%00", "a".repeat(121), "a%E2%80%AEb"]) {
    headers.set("x-label", label);
    assert.equal(canvasFields(headers), null);
  }
  for (const size of [0, 1024, rgbSize - 1, rgbSize + 1])
    assert.equal(
      await renderBackground(request(Buffer.alloc(size)), workspace, values),
      null,
    );
});
test("server creates a fresh metadata-free WebP, scoping retries to the exact workspace and colors", async () => {
  const rgb = Buffer.alloc(rgbSize, 70);
  rgb.write("RIFF source metadata stays out");
  const image = await renderBackground(request(rgb), workspace, values);
  assert.ok(image);
  const info = await sharp(image.pixels).metadata();
  assert.equal(info.format, "webp");
  assert.equal(info.width, width);
  assert.equal(info.height, height);
  assert.equal(info.exif, undefined);
  assert.ok(!image.pixels.includes("source metadata"));
  assert.equal(
    (await renderBackground(request(rgb), workspace, values))?.id,
    image.id,
  );
  assert.notEqual(
    (await renderBackground(request(rgb), randomUUID(), values))?.id,
    image.id,
  );
  rgb[500] = 250;
  assert.notEqual(
    (await renderBackground(request(rgb), workspace, values))?.id,
    image.id,
  );
});
