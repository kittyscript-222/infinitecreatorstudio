import test from "node:test";
import assert from "node:assert/strict";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import {
  covers,
  examples,
  collections,
  compositionAt,
  setSlideTemplate,
} from "../lib/carousel-templates";
import { headline } from "../lib/carousel-art";
import { artPlan } from "../lib/carousel-direction";
import { example, deckFile, openDeck } from "../lib/local-deck";
import { styleSchema, type Draft } from "../lib/ai/model";
import { arrangeLayouts } from "../lib/draft-edits";
import { draftSignature, reconcileDraft } from "../lib/reconcile-draft";
import { draw } from "../lib/render";
import { slide } from "../lib/slide";

const original = { ...example, kind: "carousel" } as unknown as Draft;
test("templates stay opt-in, follow slides, and survive project and revision saves", async () => {
  assert.equal(compositionAt(example, 0), "Classic");
  const { next } = artPlan(original, "Studio mix, centered", []);
  assert.deepEqual(next.lines, original.lines);
  assert.deepEqual(
    next.lines.map((_, i) => compositionAt(next, i)),
    [
      "Big number",
      "Wishlist",
      "Notebook",
      "Photo dump",
      "Camera roll",
      "Sticky note",
    ],
  );
  const edited = {
    ...next,
    style: { ...next.style, layouts: setSlideTemplate(next, 1, "Photo Booth") },
  };
  assert.notEqual(draftSignature(edited), draftSignature(next));
  assert.equal(arrangeLayouts(edited, 1, "up")?.[0]?.template, "Photo Booth");
  const saved = { ...next, caption: "new caption" };
  const merged = reconcileDraft(next, edited, saved);
  assert.equal(merged.draft.caption, "new caption");
  assert.equal(compositionAt(merged.draft, 1), "Photo Booth");
  const deck = { ...example, style: edited.style };
  const reopened = await openDeck(deckFile(deck));
  assert.equal(compositionAt(reopened.deck, 1), "Photo Booth");
  assert.equal(reopened.deck.style.template, "Studio mix");
  assert.equal(
    styleSchema.safeParse({ ...next.style, template: "unknown" }).success,
    false,
  );
});
test("manual headline breaks and automatic number emphasis keep the original copy", () => {
  assert.deepEqual(headline("A week in\nphotos\nfrom my desk"), [
    "A week in",
    "photos",
    "from my desk",
  ]);
  assert.equal(headline("If you had 3 posts this week")[1], "3 posts");
  assert.equal(
    headline("Find your voice").filter(Boolean).join(" "),
    "Find your voice",
  );
});
test("all deck compositions render long text and 9:16 stories and publish as 4:5 JPEGs", async () => {
  const canvas = createCanvas(1080, 1350);
  const image = createCanvas(128, 128);
  const pixels = image.toBuffer("image/png");
  for (const template of collections) {
    const d = {
      ...original,
      style: { ...original.style, template },
      lines: ["W".repeat(240), "Long copy with several words. ".repeat(8)],
    };
    for (const story of [true, false]) {
      const result = draw(
        canvas as unknown as HTMLCanvasElement,
        d,
        0,
        undefined,
        story,
      );
      assert.ok(result.rows >= 2 && result.font >= 18, template);
      assert.equal(canvas.height, story ? 1920 : 1350);
    }
    const jpeg = await loadImage(await slide(d, 1, pixels));
    assert.equal(jpeg.width, 1080);
    assert.equal(jpeg.height, 1350);
  }
});
test("all nine cover styles survive local saves and render with no external assets", async () => {
  const deck = {
    ...example,
    lines: covers.map((name) => examples[name]),
    style: {
      ...example.style,
      template: "Studio mix" as const,
      byline: "@example",
    },
  };
  const { deck: loaded } = await openDeck(deckFile(deck));
  assert.equal(loaded.style.byline, "@example");
  const files = new Set<string>();
  for (const [i, cover] of covers.entries()) {
    assert.equal(compositionAt(loaded, i), cover);
    const bytes = await slide({ ...original, ...loaded }, i);
    const image = await loadImage(bytes);
    assert.equal(image.width, 1080);
    assert.equal(image.height, 1350);
    files.add(bytes.toString("base64"));
  }
  assert.equal(files.size, 9);
  const layouts = setSlideTemplate(deck, 0, "Notebook");
  if (layouts[0]) layouts[0].scene = "Flat lay";
  const saved = await openDeck(
    deckFile({ ...deck, style: { ...deck.style, layouts } }),
  );
  assert.equal(saved.deck.style.layouts?.[0]?.scene, "Flat lay");
});
test("deck imports reject remote photo sheets and arbitrary file references", async () => {
  for (const src of [
    "https://example.org/images.webp",
    "file:///photos.png",
    "data:text/html,hello",
  ]) {
    const file = new Blob([
      JSON.stringify({ project: example, coverPhotos: src }),
    ]);
    await assert.rejects(openDeck(file));
  }
});
