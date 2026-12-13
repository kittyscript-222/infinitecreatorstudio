import test from "node:test";
import assert from "node:assert/strict";
import { deckFile, example, openDeck } from "../lib/local-deck";
import { applyTiming, openScript, prepareScript } from "../lib/prompter";
import { srt } from "../lib/edit";
import { importSrt } from "../lib/reel-subtitles";

test("rehearsal cues preserve wording and pace through Reel Studio import", () => {
  const text =
    "Where do we start? With a camera.\n\nOne   more take\nThis example keeps going for at least eleven words without ending early";
  const { segments, count, duration } = prepareScript(text, 120);
  assert.equal(count, text.split(/\s+/).length);
  assert.equal(duration, count / 2);
  assert.deepEqual(
    segments.slice(0, 3).map((c) => c.text),
    ["Where do we start?", "With a camera.", "One more take"],
  );
  assert.equal(segments.length, 5);
  assert.equal(segments.at(-1)?.end, duration);
  assert.ok(
    segments.every(
      (cue, i) =>
        cue.start === (segments[i - 1]?.end ?? 0) && cue.end > cue.start,
    ),
  );
  const captions = srt(segments.map((c) => ({ ...c, word: c.text })));
  assert.deepEqual(
    importSrt(captions, duration).map((c) => c.word),
    text.split(/\s+/),
  );
  assert.equal(prepareScript("  \n", 120).segments.length, 0);
  assert.throws(() => prepareScript("invalid", 0));
  assert.throws(() => prepareScript("a".repeat(12001), 120));
});

test("editable carousel files keep unfinished slides and cannot reference hosted assets", async () => {
  const deck = { ...example, lines: ["Intro", ""] };
  assert.deepEqual((await openDeck(deckFile(deck))).deck, deck);
  for (const invalid of [
    { project: { ...example, lines: ["Only one"] } },
    { project: { ...example, lines: ["Intro", "a".repeat(241)] } },
    { project: { ...example, style: { ...example.style, photo: "remote" } } },
    { project: example, background: "https://example.test/image.jpg" },
    { project: example, background: "data:image/svg+xml;base64,AAAA" },
  ])
    await assert.rejects(openDeck(new Blob([JSON.stringify(invalid)])));
  await assert.rejects(openDeck(new Blob([" ".repeat(4200001)])));
});

test("reading marks preserve pauses and require complete increasing timestamps", () => {
  const script = prepareScript("Look here\nAnother cue", 140);
  const marked = applyTiming(script, [1.36, 5.22]);
  assert.equal(marked.duration, 5.22);
  assert.equal(marked.segments[1].start, 1.36);
  assert.equal(marked.segments[0].end, 1.36);
  assert.notDeepEqual(marked.segments, script.segments);
  for (const ends of [[1], [0, 2], [2, 1], [2, 2.0001], [3, NaN], [2, 86400]])
    assert.throws(() => applyTiming(script, ends));
});
test("script file imports normalize newlines and reject empty, binary and oversized content", async () => {
  assert.equal(
    await openScript(new Blob(["\ufeffStart\r\nFinish"])),
    "Start\nFinish",
  );
  for (const value of [
    "",
    "   ",
    "a".repeat(12001),
    "a\0b",
    new Uint8Array([255]),
  ])
    await assert.rejects(openScript(new Blob([value])));
});
