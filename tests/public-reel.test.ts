import test from "node:test";
import assert from "node:assert/strict";
import { permalink, publicVideo, importPublicReel } from "../lib/public-reel";
const link = "https://www.instagram.com/reel/Abc123_-/";
const video = "https://scontent.cdninstagram.com/v/t42/demo.mp4?x=2&y=3";
test("canonicalize shared reel links and reject offsite inputs", () => {
  for (const value of [
    link + "?igsh=share#token",
    "instagram.com/reels/Abc123_-",
    "https://instagram.com/name/reel/Abc123_-/",
  ])
    assert.equal(permalink(value), link);
  for (const bad of [
    "http://instagram.com/reel/Abc123/",
    "https://example.com/reel/Abc123/",
    "https://instagram.com/accounts/login/",
    "https://example.com@instagram.com/reel/Abc123/",
  ])
    assert.equal(permalink(bad), undefined);
});
test("read public video metadata and restrict media hosts", () => {
  assert.equal(
    publicVideo(
      '<meta content="' +
        video.replace("&", "&amp;") +
        '" property="og:video">',
      link,
    ),
    video,
  );
  assert.equal(
    publicVideo(
      '<script>{"shortcode":"Abc123_-","video_url":"' +
        video.replace("&", "\\u0026") +
        '"}</script>',
      link,
    ),
    video,
  );
  assert.equal(
    publicVideo(
      '<video src="https://cdninstagram.com.example.org/video.mp4">',
      link,
    ),
    undefined,
  );
  assert.equal(
    publicVideo(
      '<script>{"shortcode":"Other123","video_url":"' + video + '"}</script>',
      link,
    ),
    undefined,
  );
});
test("public import streams only a media response and never follows login redirects", async () => {
  const seen: string[] = [];
  const result = await importPublicReel(
    link + "?igsh=123",
    new AbortController().signal,
    async (url, init) => {
      assert.equal(init?.redirect, "manual");
      seen.push(String(url));
      if (url === link + "embed/")
        return new Response('<video src="' + video + '">', {
          headers: { "Content-Type": "text/html" },
        });
      return new Response("clip", { headers: { "Content-Type": "video/mp4" } });
    },
  );
  assert.deepEqual(seen, [link + "embed/", video]);
  assert.equal(await result.text(), "clip");
  const blocked = await importPublicReel(
    link,
    new AbortController().signal,
    async () =>
      new Response(null, {
        status: 302,
        headers: { location: "https://www.instagram.com/accounts/login/" },
      }),
  );
  assert.equal(blocked.status, 422);
});

test("allow canonical Instagram redirects for the same Reel only", async () => {
  const urls: string[] = [];
  const result = await importPublicReel(
    link,
    new AbortController().signal,
    async (url) => {
      urls.push(String(url));
      if (url === link + "embed/")
        return new Response(null, {
          status: 302,
          headers: { location: "/creator/reel/Abc123_-/embed/?igsh=tracking" },
        });
      if (url === video)
        return new Response("preview", {
          headers: { "Content-Type": "video/mp4" },
        });
      return new Response(
        '<meta property="og:video" content="' + video + '">',
        { headers: { "Content-Type": "text/html" } },
      );
    },
  );
  assert.equal(
    urls[1],
    "https://www.instagram.com/creator/reel/Abc123_-/embed/",
  );
  assert.equal(await result.text(), "preview");
});
