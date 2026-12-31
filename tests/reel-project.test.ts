import test from "node:test";
import assert from "node:assert/strict";
import { quickCutaways } from "../lib/rough-cut";
import {
  cutDuration,
  inOrder,
  history,
  historyFor,
} from "../lib/reel-timeline";
import { validTimeline, projectKey } from "../lib/reel-project";
import { audioSequence, importSrt, retimeWords } from "../lib/reel-subtitles";
import { omitWord } from "../lib/edit";
import { matchSheet, parseSheet } from "../lib/scene-provider";

const shots = [
  { source: 0, start: 2, length: 3, beat: 0 },
  { source: 1, start: 0, length: 1, beat: 1 },
];
const timing = [
  { start: 0, end: 3 },
  { start: 3, end: 4 },
];
test("split and swap preserve caption boundaries and stay within available footage", () => {
  const initial = historyFor(shots);
  const split = history(initial, { type: "split", at: 1 });
  assert.equal(split.current.shots[1].start, 3);
  assert.deepEqual(audioSequence(split.current.shots), audioSequence(shots));
  assert.ok(validTimeline(split.current.shots, [5, 1], timing));
  assert.equal(
    history(split, { type: "swap", index: 2, durations: [5, 1] }),
    split,
  );
  const swapped = history(split, { type: "swap", index: 2, durations: [5, 3] });
  assert.equal(swapped.current.shots[1].source, 1);
  assert.notDeepEqual(
    audioSequence(swapped.current.shots),
    audioSequence(shots),
  );
  assert.ok(validTimeline(swapped.current.shots, [5, 3], timing));
  assert.equal(history(swapped, { type: "undo" }).current, split.current);
  assert.equal(history(initial, { type: "split", at: 2.99 }), initial);
});
test("one drag records one undo and editing cancels redo", () => {
  const origin = historyFor(shots);
  const first = history(origin, {
    type: "change",
    patch: { start: 1 },
    drag: true,
  });
  const second = history(first, {
    type: "change",
    patch: { start: 0 },
    drag: true,
  });
  const undo = history(second, { type: "undo" });
  assert.equal(undo.current, origin.current);
  assert.equal(history(undo, { type: "redo" }).current, second.current);
  assert.equal(history(undo, { type: "split", at: 1 }).future.length, 0);
});
test("device keys isolate accounts, workspaces and reels, corrupt timelines fail closed", () => {
  assert.equal(
    projectKey("a", "b", "quick", "profile"),
    projectKey("a", "b", "quick:profile"),
  );
  assert.notEqual(
    projectKey("a", "b", "quick", "profile"),
    projectKey("a", "b", "quick"),
  );
  assert.equal(
    new Set([
      projectKey("a", "b", "c"),
      projectKey("d", "b", "c"),
      projectKey("a", "d", "c"),
      projectKey("a", "b", "d"),
    ]).size,
    4,
  );
  assert.equal(validTimeline(shots, [4, 2], timing), false);
  assert.equal(validTimeline(shots.slice(0, 1), [5, 2], timing), false);
  assert.equal(validTimeline([...shots].reverse(), [5, 2], timing), false);
});
test("subtitle import estimates word times and permits manual cleanup overrides", () => {
  const srt = "1\r\n00:00:01,000 --> 00:00:02,000\r\n<i>um</i> hello";
  const [um, hello] = importSrt(srt, 2);
  assert.deepEqual(um, { word: "um", start: 1, end: 1.5 });
  assert.equal(omitWord({ ...um, decision: "keep" }, true), false);
  assert.equal(omitWord({ ...hello, decision: "cut" }, false), true);
  assert.throws(() => importSrt(srt, 1));
  assert.throws(() => importSrt(srt + "\n\n" + srt, 3));
});
test("cloud matching bounds raw pixel rows, script and model choices", async () => {
  function pack(n: number, rows: number) {
    const text = Buffer.from(JSON.stringify(Array(n).fill("Line")));
    const length = Buffer.alloc(4);
    length.writeUInt32LE(text.length);
    return Buffer.concat([length, text, Buffer.alloc(480 * 144 * 4 * rows)]);
  }
  assert.equal(parseSheet(pack(4, 1)), undefined);
  assert.equal(parseSheet(pack(5, 11)), undefined);
  assert.equal(parseSheet(pack(5, 1).subarray(0, -1)), undefined);
  const sheet = parseSheet(pack(5, 1))!;
  const mock =
    (frame: number, count = 5, stop = "tool_use") =>
    async (url: unknown, init?: RequestInit) => {
      assert.equal(url, "https://api.anthropic.com/v1/messages");
      const headers = new Headers(init?.headers);
      assert.equal(headers.get("x-api-key"), "mock");
      assert.equal(headers.get("anthropic-version"), "2023-06-01");
      assert.equal(headers.has("authorization"), false);
      assert.equal(init?.redirect, "error");
      const request = JSON.parse(String(init?.body));
      assert.equal(request.tool_choice.name, "plan_cut");
      assert.equal(
        request.tools[0].input_schema.properties.shots.items.properties.frame
          .maximum,
        2,
      );
      const [image, script] = request.messages[0].content;
      assert.equal(image.source.media_type, "image/jpeg");
      assert.equal(image.source.type, "base64");
      assert.match(image.source.data, /^\/9j\//);
      assert.deepEqual(JSON.parse(script.text), sheet.lines);
      return Response.json({
        stop_reason: stop,
        content: [
          {
            type: "tool_use",
            name: "plan_cut",
            input: {
              shots: Array(count).fill({
                frame,
                subject: 35,
                look: "auto",
                transition: "cut",
              }),
            },
          },
        ],
      });
    };
  assert.equal((await matchSheet(sheet, "mock", mock(2)))[0].subject, 35);
  await assert.rejects(matchSheet(sheet, "mock", mock(3)));
  await assert.rejects(matchSheet(sheet, "mock", mock(0, 4)));
  await assert.rejects(matchSheet(sheet, "mock", mock(0, 5, "max_tokens")));
  await assert.rejects(
    matchSheet(sheet, "mock", async () =>
      Response.json({ error: "rate limited" }, { status: 429 }),
    ),
    /unavailable/,
  );
});

test("quick edits move whole unequal shots and close deleted gaps", () => {
  const start = historyFor(shots);
  const moved = history(start, { type: "move", from: 0, to: 1 });
  assert.deepEqual(moved.current.shots, [shots[1], shots[0]]);
  assert.equal(moved.current.selected, 1);
  assert.ok(validTimeline(moved.current.shots, [5, 1], timing, true));
  assert.equal(validTimeline(moved.current.shots, [5, 1], timing), false);
  const trimmed = history(moved, { type: "split", at: 1, keep: "after" });
  assert.deepEqual(trimmed.current.shots[1], {
    source: 0,
    beat: 0,
    start: 3,
    length: 2,
    direction: undefined,
  });
  const copy = history(trimmed, { type: "duplicate" });
  assert.equal(cutDuration(copy.current.shots), 5);
  const drop = history(copy, { type: "delete" });
  assert.deepEqual(drop.current.shots, trimmed.current.shots);
  assert.equal(history(drop, { type: "undo" }).current, copy.current);
  assert.equal(history(trimmed, { type: "undo" }).current, moved.current);
  assert.equal(
    cutDuration(
      history(start, { type: "split", at: 1, keep: "before" }).current.shots,
    ),
    2,
  );
});

test("quick cut keeps full recordings in order and always retains a shot", () => {
  const ordered = inOrder([8, 11, 50, 3]);
  assert.deepEqual(
    ordered.map((s) => s.length),
    [8, 11, 50, 3],
  );
  assert.equal(cutDuration(ordered), 72);
  assert.ok(validTimeline(inOrder([73]), [73], timing, true));
  const full = historyFor(ordered);
  assert.equal(history(full, { type: "duplicate" }), full);
  const one = historyFor(inOrder([1]));
  assert.equal(history(one, { type: "delete" }), one);
  assert.equal(history(one, { type: "move", from: 0, to: 1 }), one);
  assert.equal(
    validTimeline([{ ...shots[0], length: 71 }], [70], timing, true),
    false,
  );
  assert.equal(
    validTimeline([{ ...shots[0], length: 0.1 }], [5], timing, true),
    false,
  );
  assert.equal(validTimeline(shots, [4, 1], timing, true), false);
});

test("automatic cutaways fit the updated quick timeline after reordering and trimming", () => {
  const sources = [12, 5].map((duration) => ({
    duration,
    url: "",
    name: "",
    samples: [{ quality: 1, time: 0, image: "" }],
  }));
  const reordered = [
    { source: 0, start: 2, length: 2, beat: 3 },
    { source: 1, start: 1, length: 3, beat: 0 },
    { source: 0, start: 4, length: 4, beat: 1 },
  ];
  const result = quickCutaways(sources, reordered);
  assert.deepEqual(
    result.map((s) => [s.source, s.start, s.length, s.beat]),
    [
      [0, 0, 2, 3],
      [1, 1, 3, 0],
      [0, 5, 4, 1],
    ],
  );
  assert.equal(cutDuration(result), cutDuration(reordered));
});

test("speech captions and manual decisions follow moved, cut and repeated footage", () => {
  const words = importSrt(
    "1\n00:00:00,000 --> 00:00:04,000\nfirst second third last",
    4,
  );
  words[1].decision = "cut";
  const next = [shots[1], { ...shots[0], start: 3, length: 1 }, shots[1]];
  const mapped = retimeWords(shots, next, words);
  assert.deepEqual(mapped, [
    { word: "last", start: 0, end: 1 },
    { word: "second", start: 1, end: 2, decision: "cut" },
    { word: "last", start: 2, end: 3 },
  ]);
  assert.equal(
    retimeWords(shots, [{ ...shots[0], start: 0 }], words),
    undefined,
  );
  assert.equal(retimeWords([...shots, shots[1]], next, words), undefined);
});

test("a split inside a word preserves that word once, and a trim clips its interval", () => {
  const words = [{ word: "speech", start: 0.5, end: 1.5 }];
  const split = history(historyFor(shots), { type: "split", at: 1 }).current
    .shots;
  assert.deepEqual(retimeWords(shots, split, words), words);
  assert.deepEqual(retimeWords(shots, split.slice(1), words), [
    { word: "speech", start: 0, end: 0.5 },
  ]);
});

test("rebuild keeps the prior trims, selection and brief for undo until footage changes", () => {
  const plan = { timing: "3,4", script: "original", message: "Original cut" };
  const loaded = history(historyFor([]), { type: "load", shots, plan });
  const trimmed = history(loaded, { type: "split", at: 1 });
  const rebuilt = history(trimmed, {
    type: "rebuild",
    shots: [shots[1]],
    plan: { ...plan, script: "new", message: "Claude" },
  });
  const undone = history(rebuilt, { type: "undo" });
  assert.deepEqual(undone.current, trimmed.current);
  assert.equal(undone.current.plan?.script, "original");
  assert.equal(history(undone, { type: "redo" }).current, rebuilt.current);
  assert.deepEqual(history(undone, { type: "load", shots, plan }), loaded);
  assert.equal(history(undone, { type: "delete" }).future.length, 0);
});
