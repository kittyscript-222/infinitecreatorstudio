import test from "node:test";
import assert from "node:assert/strict";
import {
  attacks,
  renderSize,
  framing,
  defaults,
  instructions,
  keepRanges,
  rate,
  silenceRanges,
  srt,
  syncCuts,
  scriptCues,
  timeline,
  type Job,
} from "../lib/edit";
import { alignTranscript, webVtt, importSrt } from "../lib/reel-subtitles";
import { transcribe, wav } from "../lib/transcription";
import { cutaways, decisions } from "../lib/rough-cut";
import { beats, type Draft } from "../lib/ai/model";

test("edit commands stay bounded and never trigger an upload", () => {
  assert.deepEqual(
    instructions("Make this faster, more cinematic and under 30 seconds"),
    { grade: "cinematic", transition: "fade", speed: 1.2, limit: 29 },
  );
  assert.deepEqual(instructions("no b-roll, remove silence and fillers"), {
    broll: false,
    silence: true,
    fillers: true,
  });
  assert.deepEqual(instructions("publish to the internet"), {});
});
test("silence detection preserves quiet footage, pads speech and merges overlapping trims", () => {
  const pcm = new Float32Array(rate * 3);
  assert.deepEqual(silenceRanges(pcm), []);
  pcm.fill(0.25, rate, 2 * rate);
  const cuts = silenceRanges(pcm);
  assert.equal(cuts.length, 2);
  assert.ok(cuts[0].end < 1 && cuts[1].start > 2);
  assert.deepEqual(
    keepRanges(4, [
      { start: 1, end: 2 },
      { start: 1.5, end: 3 },
    ]),
    [
      { start: 0, end: 1 },
      { start: 3, end: 4 },
    ],
  );
});
const job = {
  settings: { ...defaults, fillers: true },
  shots: [
    { beat: 0, source: 0, start: 3, length: 1 },
    { beat: 1, source: 1, start: 4, length: 2 },
  ],
  words: [
    { word: "Um,", start: 0.8, end: 1.2 },
    { word: "Hello", start: 1.4, end: 2 },
  ],
} as Job;
test("filler edits cross source boundaries, retime speech captions, audio and video", () => {
  const pcm = new Float32Array(rate * 3).fill(0.1);
  const cut = timeline(job, pcm);
  assert.equal(cut.sound.length, 2.6 * rate);
  assert.equal(cut.clips.length, 2);
  assert.equal(cut.clips[1].start, 4.2);
  assert.equal(cut.captions.length, 1);
  assert.match(srt(cut.captions), /00:00:01,000 --> 00:00:01,600\nHello/);
  const fast = timeline(
    { ...job, settings: { ...job.settings, speed: 1.2, limit: 1 } },
    pcm,
  );
  assert.equal(fast.clips.at(-1)?.until, 1);
  assert.equal(fast.sound.length, rate);
});
test("a full take retains quiet speech and the ending after pause and um/uh cleanup", () => {
  const pcm = new Float32Array(73 * rate).fill(0.005);
  pcm.fill(0, rate * 10, rate * 12);
  const cut = timeline(
    {
      ...job,
      shots: [{ source: 0, start: 0, length: 73, beat: 0 }],
      settings: {
        ...defaults,
        editorial: true,
        limit: 73,
        silence: true,
        fillers: true,
      },
      words: [
        { word: "Um,", start: 1, end: 1.25 },
        { word: "hmm", start: 5, end: 5.3 },
        { word: "uh", start: 61, end: 61.25 },
        { word: "ending", start: 72.5, end: 73 },
      ],
    },
    pcm,
  );
  assert.deepEqual(
    cut.captions.map((w) => w.word),
    ["hmm", "ending"],
  );
  assert.ok(Math.abs(cut.duration - 70.88) < 0.001);
  assert.equal(cut.captions.at(-1)?.end, cut.duration);
});
test("beat sync adjusts adjacent shots without changing total duration", () => {
  const music = new Float32Array(rate * 3);
  music.fill(0.5, rate * 0.9, rate * 0.95);
  const cut = timeline(job, music);
  syncCuts(cut.clips, attacks(music));
  assert.equal(cut.clips[0].until, 0.9);
  assert.equal(cut.clips[1].at, 0.9);
  assert.equal(cut.clips[1].until, cut.duration);
});
test("B-roll reserves the first source for narration and uses extra clips for cutaways", () => {
  const timing = beats({
    duration: 15,
    lines: ["a", "b", "c", "d", "e"],
  } as Draft);
  const source = {
    name: "take",
    url: "blob:take",
    duration: 15,
    samples: [{ time: 2, image: "", quality: 1 }],
  };
  const shots = cutaways([source, source], [], timing);
  assert.deepEqual(
    shots.map((s) => s.source),
    [0, 1, 0, 1, 0],
  );
  assert.deepEqual(
    shots.filter((s) => !s.source).map((s) => s.start),
    [0, 5, 12],
  );
  assert.throws(() => cutaways([source], [], timing));
});
test("AI shot recommendations reject invalid crop and scene indices", () => {
  const good = { frame: 1, subject: 20, look: "bright", transition: "cut" };
  assert.deepEqual(decisions([good], 2, 1), [good]);
  for (const change of [
    { frame: 2 },
    { subject: -5 },
    { transition: "invalid" },
    { look: "invalid" },
  ])
    assert.equal(decisions([{ ...good, ...change }], 2, 1), undefined);
});
test("transcription sends only mono PCM as WAV and validates word timestamps", async () => {
  const data = new Uint8Array(32000);
  assert.equal(new DataView(wav(data).buffer).getUint32(24, true), 16000);
  const words = await transcribe(data, "fixture", async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/audio/transcriptions");
    const form = options!.body as FormData;
    assert.equal((form.get("file") as Blob).size, 32044);
    assert.equal(form.get("timestamp_granularities[]"), "word");
    return Response.json({
      words: [
        { start: 0, end: 0.5, word: " hello" },
        { start: 2, end: 3, word: "outside" },
      ],
    });
  });
  assert.deepEqual(words, [{ start: 0, end: 0.5, word: "hello" }]);
  await assert.rejects(
    transcribe(data, "fixture", async () =>
      Response.json({ words: [{ start: -1, end: 0, word: "bad" }] }),
    ),
  );
});

test("edited script SRT merges split beats and uses the shortened duration", () => {
  const cut = timeline(job, new Float32Array(3 * rate));
  const cues = scriptCues(cut.clips, ["First", "Second"]);
  assert.equal(cues[1].start, 0.8);
  assert.equal(cues[1].end, 2.6);
  assert.equal(srt([]), "");
});

test("formats support exact encoder dimensions and existing vertical projects", () => {
  assert.deepEqual(renderSize(undefined, "hd"), {
    width: 1080,
    height: 1920,
    scale: 1,
  });
  assert.deepEqual(renderSize("landscape", "4k"), {
    width: 3840,
    height: 2160,
    scale: 2,
  });
  assert.deepEqual(renderSize("feed", "preview"), {
    width: 360,
    height: 450,
    scale: 1 / 3,
  });
  assert.deepEqual(renderSize("square", "hd"), {
    width: 1080,
    height: 1080,
    scale: 1,
  });
  assert.deepEqual(instructions("Widescreen, fit entire video"), {
    format: "landscape",
    fit: true,
  });
  assert.deepEqual(instructions("square, fill frame"), {
    format: "square",
    fit: false,
  });
  assert.deepEqual(instructions("4:5 under 20 seconds"), {
    format: "feed",
    limit: 19,
  });
});
test("fit preserves all source pixels even with a punch-in and fill covers each frame", () => {
  for (const f of ["portrait", "square", "feed", "landscape"] as const) {
    const frame = renderSize(f, "hd");
    for (const image of [
      { width: 1920, height: 1080 },
      { width: 1080, height: 1920 },
    ]) {
      const fit = framing(frame, image, true, 1.09);
      const fill = framing(frame, image, false, 1);
      assert.ok(fit.w <= frame.width && fit.h <= frame.height);
      assert.ok(fit.w === frame.width || fit.h === frame.height);
      assert.ok(fill.w >= frame.width && fill.h >= frame.height);
      for (const result of [fit, fill])
        assert.ok(
          Math.abs(result.w / result.h - image.width / image.height) < 0.00001,
        );
    }
  }
});
test("local transcript timing skips long pauses and rejects unusable input", () => {
  const audio = new Int16Array(16000 * 4);
  assert.throws(() => alignTranscript("hello", audio), /clear audio/);
  audio.fill(6000, 8000, 24000);
  audio.fill(9000, 40000, 56000);
  assert.deepEqual(alignTranscript("Red blue", audio), [
    { word: "Red", start: 0.5, end: 1.5 },
    { word: "blue", start: 2.5, end: 3.5 },
  ]);
  assert.throws(() => alignTranscript(" ", audio));
  assert.throws(() => alignTranscript("word ".repeat(100), audio), /Too many/);
  const many = alignTranscript("one two three four five six seven", audio);
  assert.equal(many.length, 7);
  assert.ok(
    many.every(
      (w, i) =>
        w.end > w.start && w.start >= (many[i - 1]?.end ?? 0) && w.end <= 3.5,
    ),
  );
});
test("WebVTT imports timed cues and round trips escaped caption text", () => {
  const words = importSrt(
    "WEBVTT\n\nNOTE sample\n\nintro\n00:00.100 --> 00:01.500 align:start\nA &amp; B",
    2,
  );
  assert.deepEqual(
    words.map((w) => w.word),
    ["A", "&", "B"],
  );
  assert.deepEqual(
    importSrt(webVtt(srt(words)), 2).map((w) => w.word),
    ["A", "&", "B"],
  );
  assert.throws(() => importSrt("WEBVTT\n\n", 2));
});
test("a word spanning a trimmed pause appears once in edited subtitles", () => {
  const audio = new Float32Array(rate * 3).fill(0.3);
  audio.fill(0, rate, 2 * rate);
  const cut = timeline(
    {
      ...job,
      settings: { ...defaults, silence: true },
      words: [{ word: "Hello", start: 0.7, end: 2.3 }],
    },
    audio,
  );
  assert.equal(cut.captions.length, 1);
  assert.equal(cut.captions[0].start, 0.7);
  assert.ok(Math.abs(cut.captions[0].end - 1.48) < 0.001);
});
test("cutaways reserve the strongest scene for the first gap and avoid looping short inserts", () => {
  const source = {
    name: "take",
    url: "blob:take",
    duration: 10,
    samples: [{ time: 1, image: "", quality: 90 }],
  };
  const beats = [
    { start: 0, end: 2, text: "Hook" },
    { start: 2, end: 6, text: "Example" },
  ];
  const alternate = {
    ...source,
    samples: [{ time: 1, image: "", quality: 80 }],
  };
  assert.equal(cutaways([source, source, alternate], [], beats)[1].source, 1);
  const shots = cutaways([source, { ...source, duration: 1 }], [], beats);
  assert.deepEqual(
    shots.map((s) => [s.source, s.start, s.length]),
    [
      [0, 0, 2],
      [1, 0, 1],
      [0, 3, 3],
    ],
  );
});
