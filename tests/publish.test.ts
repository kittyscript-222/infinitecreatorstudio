import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { signMedia, verifyMedia, publishCarousel } from "../lib/publication";
import { slide } from "../lib/slide";
import { draftSchema } from "../lib/ai/model";
import sharp from "sharp";
test("media tickets expire and bind the slide to one job and lease", () => {
  const data = {
    id: randomUUID(),
    workspace: randomUUID(),
    actor: randomUUID(),
    lease: randomUUID(),
    index: 2,
    expires: Date.now() + 5000,
  };
  const token = signMedia(data, "test");
  assert.deepEqual(verifyMedia(token, "test"), data);
  assert.equal(verifyMedia(token + "x", "test"), undefined);
  assert.equal(verifyMedia(token, "other"), undefined);
  assert.equal(
    verifyMedia(signMedia({ ...data, expires: 0 }, "test"), "test"),
    undefined,
  );
});
test("server media renderer produces Instagram JPEGs", async () => {
  const d = draftSchema.parse({
    lines: ["Make a plan", "Take time", "Try again"],
    caption: "Today",
    variants: ["A", "B", "C"],
    angle: "Practice",
    mode: "Teach",
    source: "Template",
    reader: "Writers",
    links: [],
    platform: "Instagram",
    kind: "carousel",
    duration: 30,
    intent: "Grow",
    topic: "Writing",
    style: {
      size: 80,
      alignment: "left",
      fonts: "Sans",
      palette: ["#ffffff", "#000000", "#0000ff"],
    },
  });
  const meta = await sharp(await slide(d, 0)).metadata();
  assert.equal(meta.format, "jpeg");
  assert.equal(meta.width, 1080);
  assert.equal(meta.height, 1350);
});
test("publication preserves order and checks authorization immediately before commit", async () => {
  const options = {
    account: "123",
    token: "mock",
    version: "v23.0",
    caption: "Caption",
    urls: ["a", "b"],
    active: async () => true,
    beforePublish: async () => true,
  };
  let published = 0;
  const mock: typeof fetch = async (url, init) => {
    const path = String(url),
      params = new URLSearchParams(String(init?.body));
    if (path.endsWith("media_publish")) {
      published++;
      return Response.json({ id: "5" });
    }
    if (path.includes("status_code"))
      return Response.json({ status_code: "FINISHED" });
    if (params.has("children")) {
      assert.equal(params.get("children"), "1,2");
      return Response.json({ id: "3" });
    }
    return Response.json({ id: params.get("image_url") === "a" ? "1" : "2" });
  };
  assert.equal(await publishCarousel(options, mock), "5");
  await assert.rejects(
    publishCarousel({ ...options, beforePublish: async () => false }, mock),
  );
  assert.equal(published, 1);
});
test("reel publication creates one video container and polls before committing", async () => {
  const calls: string[] = [];
  const request: typeof fetch = async (url, init) => {
    const path = String(url);
    if (path.endsWith("/media")) {
      const params = new URLSearchParams(String(init?.body));
      assert.equal(params.get("media_type"), "REELS");
      assert.equal(params.get("video_url"), "signed");
      calls.push("video");
      return Response.json({ id: "22" });
    }
    if (path.includes("status_code")) {
      calls.push("poll");
      return Response.json({ status_code: "FINISHED" });
    }
    calls.push("send");
    return Response.json({ id: "23" });
  };
  assert.equal(
    await publishCarousel(
      {
        account: "1",
        version: "v23.0",
        token: "mock",
        urls: ["signed"],
        reel: true,
        caption: "Script",
        active: async () => true,
        beforePublish: async () => {
          calls.push("check");
          return true;
        },
      },
      request,
    ),
    "23",
  );
  assert.deepEqual(calls, ["video", "poll", "check", "send"]);
});
