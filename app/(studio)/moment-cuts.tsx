"use client";
import { clipGoals, clipBrief, highlightSet } from "@/lib/clip-director";
import { clipNotes, clipArc, shortlist } from "@/lib/campaign-plan";
import Pack from "./campaign-pack";
import { overlaps } from "@/lib/creative-review";
import Link from "next/link";
import { queueRecording } from "@/app/recording";
import { useMemo } from "react";
import {
  folderPicker,
  createQueue,
  exportQueue,
  type FolderQueue,
} from "@/lib/reel-folder";
import { download } from "@/lib/render";
import { omitWord } from "@/lib/edit";
import {
  reelStyle,
  learnedEdits,
  styleHistory,
  ignoredGroups,
} from "@/lib/reel-style";
import { storyOptions } from "@/lib/reel-stories";
import { openings } from "@/lib/reel-review";
import { Rate } from "@/app/feedback-center";
import { useState, useEffect, useRef } from "react";
import { Sparkles, Download } from "lucide-react";
import { defaults, type Word, type Job } from "@/lib/edit";
import type { Source } from "@/lib/rough-cut";
import type { Draft } from "@/lib/ai/model";
import {
  pickBatch,
  trimMoment,
  assembledTranscript,
  moments,
  momentShots,
  type Moment,
} from "@/lib/reel-moments";
import { review, scanLevels } from "@/lib/moment-scan";
import { availableCaptionModel, localCaptions } from "@/lib/local-captions";
import { importSrt } from "@/lib/reel-subtitles";
import { feedback, UserError } from "@/lib/user-error";
import { reportFailure } from "@/lib/failures";
import { render } from "./finish-reel";
import css from "./moment-cuts.module.css";

type Pick = Moment & {
  original?: Moment;
  skipped?: boolean;
  preview?: string;
  hd?: string;
  problem?: string;
  checks?: import("@/lib/cut-check").Check[];
};
function stamp(n: number) {
  return Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
}
export function polishSettings(c: Moment, style?: Partial<Job["settings"]>) {
  return {
    ...defaults,
    editorial: true,
    faces: true,
    voiceBalance: c.words.length > 0,
    highlight: false,
    transition: "cut" as const,
    silence: true,
    fillers: c.words.length > 0,
    ...style,
    format: "portrait" as const,
  };
}
function TrimPick({
  clip,
  source,
  disabled,
  apply,
}: {
  clip: Pick;
  source: Source;
  disabled: boolean;
  apply: (m: Moment) => void;
}) {
  const original = clip.original ?? clip;
  const [from, start] = useState(clip.start - original.start);
  const [to, end] = useState(
    Math.min(original.length, clip.start - original.start + clip.length),
  );
  const player = useRef<HTMLVideoElement>(null);
  const [error, fail] = useState("");
  const [expanded, expand] = useState(false);
  const stories = useMemo(
    () => (expanded ? storyOptions(original.words, original.length) : []),
    [expanded, original],
  );
  const choices = expanded ? openings(original.words, to) : [];
  const cut =
    from >= 0 && to <= original.length && to - from >= 1
      ? trimMoment(original, from, to)
      : undefined;
  function seek(at: number) {
    const v = player.current;
    if (v) {
      v.pause();
      v.currentTime = original.start + at;
    }
  }
  return (
    <details
      onToggle={(e) => {
        expand(e.currentTarget.open);
        if (!e.currentTarget.open) player.current?.pause();
      }}
    >
      <summary>Trim & review</summary>
      {expanded && (
        <fieldset disabled={disabled} className={css.trim}>
          <video
            ref={player}
            aria-label="Original footage"
            playsInline
            muted={false}
            src={source.url}
            preload="metadata"
            onPlay={(e) => {
              const v = e.currentTarget;
              v.closest("section")
                ?.querySelectorAll("video")
                .forEach((other) => {
                  if (other !== v) other.pause();
                });
            }}
            onLoadedMetadata={() => seek(from)}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (cut && !v.paused && v.currentTime >= cut.start + cut.length)
                v.pause();
            }}
          />
          {!!stories.length && (
            <div className={css.openings}>
              <strong>Try a different cut</strong>
              <small>
                Choose a passage, play the source, then apply to replace this
                pick.
              </small>
              {stories.map((story) => (
                <button
                  type="button"
                  className="secondary"
                  key={story.name}
                  aria-pressed={from === story.from && to === story.to}
                  onClick={() => {
                    start(story.from);
                    end(story.to);
                    seek(story.from);
                  }}
                >
                  <strong>
                    {story.name} · {(story.to - story.from).toFixed(1)}s
                  </strong>
                  <small>{story.why}</small>
                  <span>{story.opening} …</span>
                  <small>Ends with “{story.ending}”</small>
                </button>
              ))}
            </div>
          )}
          {choices.length > 0 && (
            <div className={css.openings}>
              <strong>Try another opening</strong>
              <small>From your recording · keeps your end point</small>
              {choices.map((choice) => (
                <button
                  type="button"
                  className="secondary"
                  key={choice.at}
                  aria-pressed={Math.abs(from - choice.at) < 0.001}
                  onClick={() => {
                    start(choice.at);
                    seek(choice.at);
                  }}
                >
                  <small>
                    {choice.at.toFixed(1)}s · {choice.reason}
                  </small>
                  <span>{choice.text}</span>
                </button>
              ))}
              <button
                className="secondary small"
                type="button"
                onClick={() => {
                  start(0);
                  seek(0);
                }}
              >
                Restore original opening
              </button>
            </div>
          )}
          {(["Start", "End"] as const).map((name, i) => (
            <label key={name}>
              {name} · {(i ? to : from).toFixed(1)}s
              <input
                type="range"
                aria-label={name + " within pick"}
                step={0.1}
                min={i ? Math.min(from + 1, original.length) : 0}
                max={i ? original.length : Math.max(0, to - 1)}
                value={i ? to : from}
                onChange={(e) => {
                  const value = Number(e.target.value);
                  if (i) end(value);
                  else start(value);
                  seek(value);
                }}
              />
            </label>
          ))}
          {cut && (
            <>
              <small>
                {cut.length.toFixed(1)}s before cleanup
                {original.words.length ? " · Snaps to whole words" : ""}
              </small>
              {cut.words.length > 0 && (
                <p className={css.script}>
                  {cut.words.map((w) => w.word).join(" ")}
                </p>
              )}
              <div className={css.row}>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    const v = player.current;
                    if (!v) return;
                    if (!v.paused) {
                      v.pause();
                      return;
                    }
                    fail("");
                    v.currentTime = cut.start;
                    void v.play().catch((e) => {
                      if (e.name !== "AbortError") {
                        reportFailure("video.moments", e);
                        fail(
                          "Source playback unavailable. Try the edited preview.",
                        );
                      }
                    });
                  }}
                >
                  Play / pause source
                </button>
                <button
                  className="secondary"
                  type="button"
                  onClick={() => {
                    start(0);
                    end(original.length);
                    seek(0);
                  }}
                >
                  Reset
                </button>
              </div>
              {clip.hd && (
                <small>
                  Save HD first to keep the current export. Applying a trim
                  replaces it.
                </small>
              )}
              {error && <p role="alert">{error}</p>}
              <button
                type="button"
                onClick={() => {
                  player.current?.pause();
                  apply(from === 0 && to === original.length ? original : cut);
                }}
              >
                Apply & preview
              </button>
            </>
          )}
          {!cut && <p>Keep at least one second.</p>}
        </fieldset>
      )}
    </details>
  );
}

export default function MomentCuts({
  styleScope,
  source,
  signedIn,
  autoRank,
  draft,
  workspace,
  disabled,
  open,
  onBusy,
}: {
  source: Source;
  signedIn: boolean;
  autoRank: boolean;
  draft: Draft;
  workspace?: string;
  disabled: boolean;
  styleScope?: string;
  open: (m: Moment, settings: Job["settings"]) => void;
  onBusy: (b: boolean) => void;
}) {
  const [transfers, showTransfers] = useState<string[]>([]);
  const style = useRef<Partial<Job["settings"]> | undefined>(undefined);
  useEffect(() => {
    style.current = undefined;
    showTransfers([]);
    if (!styleScope) return;
    try {
      const raw = localStorage.getItem(
        "ics:finish:v1:" + styleScope + ":picks",
      );
      if (raw) style.current = reelStyle.parse(JSON.parse(raw));
      const key = "ics:finish:v1:" + styleScope + ":history";
      if (!raw && localStorage.getItem(key + ":auto") === "yes") {
        const rows = styleHistory.parse(
          JSON.parse(localStorage.getItem(key) ?? "[]"),
        );
        const ignored = ignoredGroups.parse(
          JSON.parse(localStorage.getItem(key + ":ignored") ?? "[]"),
        );
        const { change, labels } = learnedEdits(rows, ignored);
        if (labels.length) {
          style.current = change;
          showTransfers(labels);
        }
      }
      if (
        localStorage.getItem(
          "ics:finish:v1:" + styleScope + ":history:lockPauses",
        ) === "yes"
      )
        style.current = {
          ...style.current,
          preservePauses: true,
          silence: false,
        };
    } catch (error) {
      style.current = { preservePauses: true, silence: false };
      showTransfers(["Style unavailable. Keeping pauses"]);
      reportFailure("video.style", error);
    }
  }, [styleScope]);
  const [clips, set] = useState<Pick[]>([]),
    [status, tell] = useState(""),
    [error, fail] = useState(""),
    [methods, label] = useState<Record<number, string>>({});
  const [page, turn] = useState(0);
  const { first, last, pages } = pickBatch(clips.length, page);
  const method = methods[page] ?? "Local picks";
  const [number, count] = useState(3),
    [mp4, format] = useState(true);
  const controller = useRef<AbortController | null>(null),
    urls = useRef(new Set<string>()),
    input = useRef<HTMLInputElement>(null);
  const consent = useRef(autoRank);
  const levels = useRef<Float32Array | null>(null);
  const running = !!status;
  useEffect(() => {
    if (!running || !navigator.wakeLock) return;
    let closed = false,
      pending = false,
      lock: WakeLockSentinel | undefined;
    async function acquire() {
      if (closed || document.hidden || pending || (lock && !lock.released))
        return;
      pending = true;
      try {
        const acquired = await navigator.wakeLock.request("screen");
        if (closed || document.hidden) await acquired.release();
        else lock = acquired;
      } catch {
        // Some devices deny wake locks in battery saver mode. Rendering can continue.
      } finally {
        pending = false;
      }
    }
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => {});
    };
  }, [running]);
  const selected = clips.slice(first, Math.min(first + number, last));
  const batch = selected.filter((c) => !c.skipped);
  function clear() {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current.clear();
  }
  const job = (c: Moment, mode: Job["action"], useMp4 = mp4): Job => ({
    action: mode,
    mp4: useMp4,
    settings: polishSettings(c, style.current),
    scriptless: true,
    draft,
    files: [source.file!],
    shots: momentShots(c),
    focus: 50,
    punch: true,
    words: c.words,
  });

  const [folders, enableFolders] = useState(false);
  const [paused, resumable] = useState<FolderQueue | null>(null);
  const [receipt, saved] = useState("");
  const summaries = useRef<string[]>([]);
  const [completed, advance] = useState(0);
  const [total, size] = useState(0);
  useEffect(() => enableFolders(typeof folderPicker() === "function"), []);
  const [previous, undo] = useState<{ selection: Pick[]; before: Pick[] }>();
  const candidates = useMemo(
    () =>
      clips.map((c) => ({
        start: c.start,
        length: c.length,
        text: c.words
          .filter((w) => !omitWord(w, polishSettings(c, style.current).fillers))
          .map((w) => w.word)
          .join(" ")
          .trim(),
      })),
    [clips],
  );
  const { included, transcripts, pairs, segments } = useMemo(() => {
    const included = clips.filter((c) => !c.skipped);
    const segments = candidates.filter((_, i) => !clips[i].skipped);
    const transcripts = segments.map((c) => c.text);
    return { included, transcripts, pairs: overlaps(transcripts), segments };
  }, [clips, candidates]);
  const [purpose, choosePurpose] = useState("Mix");
  const highlights = useMemo(
    () => highlightSet(candidates, purpose),
    [candidates, purpose],
  );
  const briefs = useMemo(
    () => candidates.map((c) => clipBrief(c.text)),
    [candidates],
  );
  const best = useMemo(() => shortlist(candidates), [candidates]);
  const combined = transcripts.filter(Boolean).join("\n\n");
  async function saveFolder(items: Pick[], resume?: FolderQueue) {
    if (controller.current) return;
    const abort = new AbortController(),
      signal = abort.signal;
    controller.current = abort;
    onBusy(true);
    fail("");
    saved("");
    tell("Choose an export folder…");
    let queue = resume;
    try {
      queue = resume ?? (await createQueue(items, mp4, signal));
      signal.throwIfAborted();
      const q = queue;
      if (!resume) summaries.current = [];
      size(q.clips.length);
      advance(q.done);
      await exportQueue(
        q,
        signal,
        async (clip, writer) => {
          const message =
            "Saving reel " + (q.done + 1) + " of " + q.clips.length;
          tell(message);
          const result = await render(
            job(clip, "hd", q.mp4),
            signal,
            (p) => tell(message + " · " + Math.round(p) + "%"),
            writer,
          );
          const { report } = result;
          const review = report
            ? [
                report.words +
                  " timed words · " +
                  report.cuts +
                  " cuts · " +
                  (report.peak === null
                    ? "Silent"
                    : "Peak " + report.peak + " dBFS"),
                ...report.issues.map(
                  (issue) => issue.at.toFixed(1) + "s · " + issue.message,
                ),
                ...(report.issues.length
                  ? []
                  : ["No automatic flags. Watch before posting."]),
              ].join("\n")
            : "Automatic checks unavailable.";
          summaries.current[q.done] = [
            "Reel " + String(q.done + 1).padStart(2, "0") + " · " + clip.title,
            "Source " +
              stamp(clip.start) +
              " · Edited length " +
              result.duration?.toFixed(1) +
              "s",
            review,
          ].join("\n");
          return result;
        },
        advance,
      );
      resumable(null);
      saved(
        "Saved " +
          q.done +
          " HD " +
          (q.done === 1 ? "reel" : "reels") +
          " and " +
          q.captions +
          " subtitle " +
          (q.captions === 1 ? "file" : "files") +
          " in " +
          q.directory.name +
          ".",
      );
    } catch (e) {
      if (!queue && e instanceof DOMException && e.name === "AbortError")
        return;
      if (queue) resumable(queue);
      if (!signal.aborted) {
        reportFailure("video.moments", e);
        fail(
          feedback(
            e,
            "Couldn’t save to this folder. Check free space and write permissions, or use individual HD downloads.",
          ),
        );
      }
    } finally {
      if (controller.current === abort) {
        controller.current = null;
        onBusy(false);
        tell("");
        size(0);
      }
    }
  }
  async function run(
    action: "scan" | "claude" | "hd" | "preview",
    file?: File,
    only?: Pick,
    revision?: Moment,
  ) {
    if (controller.current) return;
    const abort = new AbortController(),
      signal = abort.signal;
    controller.current = abort;
    onBusy(true);
    fail("");
    tell("Looking for strong openings…");
    let picks = clips;
    const targetPage = action === "scan" ? 0 : page;
    try {
      if (action === "scan") {
        if (source.duration > 7200)
          throw new UserError(
            "Choose a recording up to two hours for automatic clips. The regular editor is still available.",
          );
        let words: Word[] = [];
        if (file) {
          if (file.size > 2000000)
            throw new UserError("Use an SRT or VTT file under 2 MB.");
          words = importSrt(await file.text(), source.duration, 50000);
        }
        if (!levels.current)
          levels.current = await scanLevels(source, signal, (p) =>
            tell("Scanning audio · " + Math.round(p * 100) + "%"),
          ).catch((e) => {
            signal.throwIfAborted();
            reportFailure("video.moments", e);
            fail("Audio scan unavailable. Using frame clarity and timing.");
            return new Float32Array();
          });
        signal.throwIfAborted();
        picks = moments(source.duration, levels.current, source.samples, words);
        if (picks.some((c) => c.words.length > 1000))
          throw new UserError(
            "Too many words in a single clip. Check the subtitle timing.",
          );
        if (!file && (await availableCaptionModel(signal))) {
          const listen = picks.slice(0, pickBatch(picks.length, 0).last);
          for (const [i, c] of listen.entries()) {
            tell("Listening on device · " + (i + 1) + " of " + listen.length);
            try {
              const audio = await render(job(c, "speech"), signal, () => {});
              if (audio.pcm)
                c.words = await localCaptions(
                  new Int16Array(audio.pcm),
                  signal,
                );
            } catch (e) {
              signal.throwIfAborted();
              reportFailure("video.moments", e);
              break;
            }
          }
          const spoken = assembledTranscript(listen, source.duration);
          if (spoken.length) {
            const refined = moments(
              source.duration,
              levels.current,
              source.samples,
              spoken,
            );
            if (refined.every((c) => c.words.length <= 1000)) picks = refined;
          }
        }
        signal.throwIfAborted();
        clear();
        label(
          file
            ? Object.fromEntries(
                Array.from(
                  { length: pickBatch(picks.length, 0).pages },
                  (_, i) => [i, "Subtitle-assisted picks"],
                ),
              )
            : {},
        );
        turn(0);
        count(3);
        set([...picks]);
      }
      const range = pickBatch(picks.length, targetPage);
      const group = picks.slice(range.first, range.last);
      if (action === "scan" || action === "claude") {
        const useCloud =
          action === "claude" || (consent.current && !file && !!workspace);
        consent.current = false;
        tell(
          useCloud
            ? "Claude is reviewing your clips…"
            : "Checking for on-device AI…",
        );
        const order = await review(
          source,
          group,
          signal,
          useCloud ? workspace : undefined,
        ).catch((e) => {
          signal.throwIfAborted();
          reportFailure("video.moments", e);
          fail(
            feedback(
              e,
              "AI review unavailable. Your original picks are still here.",
            ),
          );
          return undefined;
        });
        signal.throwIfAborted();
        if (order) {
          const ranked = order.map(({ row, title, reason }) => ({
            ...group[row],
            title,
            reason,
          }));
          picks = [
            ...picks.slice(0, range.first),
            ...ranked,
            ...picks.slice(range.last),
          ];
          set(picks);
          label((current) => ({
            ...current,
            [targetPage]: useCloud ? "Claude picks" : "On-device AI picks",
          }));
        }
      }
      const mode = action === "hd" ? "hd" : "preview";
      const queue = (
        only
          ? [only]
          : picks.slice(
              range.first,
              Math.min(
                range.last,
                range.first + (action === "scan" ? 3 : number),
              ),
            )
      ).filter((c) => (only || !c.skipped) && (!c[mode] || revision));
      for (const [i, c] of queue.entries()) {
        const message =
          (mode === "hd" ? "Rendering HD" : "Editing preview") +
          " · " +
          (i + 1) +
          " of " +
          queue.length;
        tell(message);
        try {
          const result = await render(job(revision ?? c, mode), signal, (p) =>
            tell(message + " · " + Math.round(p) + "%"),
          );
          signal.throwIfAborted();
          if (!result.file) throw Error("Missing media");
          const url = URL.createObjectURL(result.file);
          urls.current.add(url);
          if (revision) {
            for (const previous of [c.hd, c.preview])
              if (previous) {
                URL.revokeObjectURL(previous);
                urls.current.delete(previous);
              }
          }
          picks = picks.map((item) =>
            item !== c
              ? item
              : revision
                ? {
                    ...revision,
                    original: c.original ?? {
                      start: c.start,
                      length: c.length,
                      title: c.title,
                      reason: c.reason,
                      words: c.words,
                    },
                    skipped: c.skipped,
                    preview: url,
                    checks: result.report?.issues,
                  }
                : {
                    ...item,
                    [mode]: url,
                    checks: result.report?.issues,
                    problem: undefined,
                  },
          );
        } catch (e) {
          signal.throwIfAborted();
          reportFailure("video.moments", e);
          picks = picks.map((item) =>
            item === c
              ? {
                  ...item,
                  problem: feedback(
                    e,
                    "Couldn’t render this clip. Try opening it in the editor.",
                  ),
                }
              : item,
          );
        }
        set(picks);
      }
    } catch (e) {
      if (!signal.aborted) {
        reportFailure("video.moments", e);
        fail(
          feedback(
            e,
            "Couldn’t analyze this recording. Try again or use the editor below.",
          ),
        );
      }
    } finally {
      if (controller.current === abort) {
        controller.current = null;
        onBusy(false);
        tell("");
      }
    }
  }
  const initial = useRef(run);
  useEffect(() => {
    const start = setTimeout(() => void initial.current("scan"), 0);
    return () => {
      clearTimeout(start);
      controller.current?.abort();
      controller.current = null;
      clear();
      onBusy(false);
    };
  }, [onBusy]);
  return (
    <section aria-label="Reel picks" className={css.panel}>
      <div className={css.row}>
        <strong>
          <Sparkles size={18} /> Reel picks
        </strong>
        <small>
          {stamp(source.duration)} source · {method}
          {transfers.length
            ? " · " + transfers.join(" · ")
            : style.current
              ? " · Profile style"
              : ""}
        </small>
      </div>
      <p className="hint">
        Vertical edits keep natural pauses and use close-ups when the words
        signal a shift. Check each opening and ending before posting. Picks stay
        in this tab. Longer recordings can yield up to 20 picks. Import
        subtitles for captions across all batches. Automatic local transcription
        runs on the first batch when an audio model is installed. Keep this tab
        open and visible. On supported devices, the screen stays awake during
        processing.
      </p>
      {styleScope && (
        <details className="panel">
          <summary>
            Repurpose Studio · {included.length} picks ·{" "}
            {stamp(included.reduce((s, c) => s + c.length, 0))} of source
            footage
          </summary>
          <p>
            {transcripts.filter(Boolean).length} captioned picks. Only checked,
            captioned clips go into the plan. Import subtitles for picks without
            captions.
          </p>
          {best.size > 0 && (
            <details className={css.box}>
              <summary>Build a highlight set</summary>
              <div className="fields">
                <label>
                  Who should these clips reach?
                  <select
                    value={purpose}
                    onChange={(e) => choosePurpose(e.target.value)}
                  >
                    {clipGoals.map((g) => (
                      <option key={g} value={g}>
                        {g === "Mix" ? "A mix of audiences" : g}
                      </option>
                    ))}
                  </select>
                </label>
                <small>
                  Up to five distinct passages with a clear opening and ending,
                  ranked from your captions. Review each suggestion in context.
                  Selecting a set replaces your selection across all batches.
                </small>
                {highlights.length === 0 && (
                  <p>
                    No complete passage matches this goal. Try a mix, or edit
                    your captions.
                  </p>
                )}
                {highlights.map((h) => (
                  <div key={h.i} className="fields">
                    <strong>
                      {h.category} · {h.title}
                    </strong>
                    <small>
                      {h.reader} · {h.reason}
                    </small>
                    <button
                      type="button"
                      className="secondary small"
                      disabled={running || disabled}
                      onClick={() => {
                        turn(Math.floor(h.i / Math.ceil(clips.length / pages)));
                        count(8);
                        requestAnimationFrame(() =>
                          document
                            .getElementById("moment-title-" + h.i)
                            ?.scrollIntoView({ block: "center" }),
                        );
                      }}
                    >
                      Review #{h.i + 1} · {stamp(clips[h.i].start)}
                    </button>
                  </div>
                ))}
                {highlights.length > 0 && (
                  <button
                    type="button"
                    disabled={disabled || running}
                    onClick={() => {
                      const selection = clips.map((c, i) => ({
                        ...c,
                        skipped: !highlights.some((h) => h.i === i),
                      }));
                      undo({ selection, before: clips });
                      set(selection);
                      count(8);
                      turn(
                        Math.floor(
                          Math.min(...highlights.map((h) => h.i)) /
                            Math.ceil(clips.length / pages),
                        ),
                      );
                    }}
                  >
                    Select highlight set · {highlights.length}
                  </button>
                )}
              </div>
            </details>
          )}
          {((best.size > 0 && best.size < clips.length) ||
            previous?.selection === clips) && (
            <div className="fields">
              <small>
                Shortlist prefers complete captioned passages and skips near
                duplicates and clips without captions. This replaces your
                selection across batches.
              </small>
              {previous?.selection === clips ? (
                <button
                  type="button"
                  className="secondary"
                  disabled={disabled || running}
                  onClick={() => {
                    set(previous.before);
                    undo(undefined);
                  }}
                >
                  Undo shortlist
                </button>
              ) : (
                <button
                  type="button"
                  className="secondary"
                  disabled={disabled || running}
                  onClick={() => {
                    const selection = clips.map((c, i) => ({
                      ...c,
                      skipped: !best.has(i),
                    }));
                    undo({ selection, before: clips });
                    set(selection);
                  }}
                >
                  Select {best.size} distinct captioned picks
                </button>
              )}
            </div>
          )}
          {pairs.length > 0 && (
            <>
              <strong>Review repeated passages</strong>
              <p>
                These clips share at least 72% of the shorter set of word pairs.
                Uncheck a pick below to exclude it. Nothing is removed
                automatically.
              </p>
              {pairs.map((p) => (
                <p key={p.first + ":" + p.second}>
                  {stamp(included[p.first].start)} and{" "}
                  {stamp(included[p.second].start)} · {p.percent}% overlap
                </p>
              ))}
            </>
          )}
          <Pack
            key={styleScope}
            scope={styleScope}
            ai={!!workspace}
            clips={segments}
          />
          {combined.length > 50000 ? (
            <p>Choose fewer picks to stay under 50,000 characters.</p>
          ) : (
            combined.length >= 2 &&
            !running && (
              <Link
                className="blue"
                href="/week?recording=1#recording"
                onNavigate={(e) => {
                  if (
                    !confirm(
                      "Leaving this page closes unsaved clips and previews. Export anything you want to keep first. Continue to the planner?",
                    )
                  )
                    return e.preventDefault();
                  queueRecording(styleScope, combined);
                }}
              >
                Plan a week from these clips →
              </Link>
            )
          )}
        </details>
      )}
      {included.length > 0 && (
        <details>
          <summary>Production sheet · {included.length} included clips</summary>
          <p className="hint">
            Download source timecodes, edit notes and available caption text for
            each pick. Check transcription and wording before publishing.
          </p>
          <button
            className="secondary small"
            type="button"
            disabled={running}
            onClick={() => {
              const text = included
                .map((c, i) => {
                  const words = c.words.filter(
                    (w) =>
                      !omitWord(w, polishSettings(c, style.current).fillers),
                  );
                  const transcript = words.map((w) => w.word).join(" ");
                  return [
                    "REEL " + (i + 1) + " · " + c.title,
                    stamp(c.start) + " – " + stamp(c.start + c.length),
                    c.reason,
                    transcript
                      ? "Cover idea · " +
                        words
                          .slice(0, 7)
                          .map((w) => w.word)
                          .join(" ")
                      : "Captions unavailable",
                    transcript,
                  ].join("\n");
                })
                .join("\n\n");
              download(
                new Blob([text], { type: "text/plain;charset=utf-8" }),
                "reel-production-sheet.txt",
              );
            }}
          >
            Download sheet
          </button>
        </details>
      )}
      {status && (
        <div className={css.row}>
          <span role="status">{status}</span>
          <button
            type="button"
            className="secondary"
            onClick={() => controller.current?.abort()}
          >
            Stop
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {!running && !clips.length && source.duration <= 7200 && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => void run("scan")}
        >
          Find clips
        </button>
      )}
      {clips.length > 0 && (
        <>
          {pages > 1 && (
            <div className={css.row}>
              <button
                className="secondary small"
                type="button"
                disabled={disabled || running || page === 0}
                onClick={() => {
                  turn(page - 1);
                  count(8);
                }}
              >
                Previous picks
              </button>
              <small role="status">
                Picks {first + 1}–{first + selected.length} of {clips.length} ·
                Batch {page + 1} of {pages}
              </small>
              <button
                className="secondary small"
                type="button"
                disabled={disabled || running || page + 1 === pages}
                onClick={() => {
                  turn(page + 1);
                  count(8);
                }}
              >
                Next picks
              </button>
            </div>
          )}
          <div className={css.grid}>
            {selected.map((c, i) => (
              <article key={c.start}>
                {c.preview || c.hd ? (
                  <video
                    controls
                    playsInline
                    preload="metadata"
                    aria-label={"Reel " + (first + i + 1)}
                    src={c.preview || c.hd}
                    onPlay={(e) => {
                      const v = e.currentTarget;
                      v.closest("section")
                        ?.querySelectorAll("video")
                        .forEach((other) => {
                          if (other !== v) other.pause();
                        });
                    }}
                  />
                ) : (
                  <div className={css.placeholder}>
                    {stamp(c.start)} – {stamp(c.start + c.length)}
                  </div>
                )}
                <small>
                  #{first + i + 1} · {stamp(c.start)} –{" "}
                  {stamp(c.start + c.length)}
                  {c.words.length ? " · Captioned" : ""}
                </small>
                <strong id={"moment-title-" + (first + i)}>{c.title}</strong>
                {candidates[first + i].text && (
                  <small>
                    {briefs[first + i].category} · {briefs[first + i].goal} ·{" "}
                    {briefs[first + i].standalone
                      ? "Complete passage"
                      : "Check the opening and ending in context"}
                  </small>
                )}
                {signedIn && (c.preview || c.hd) && <Rate area="Edited reel" />}
                <p className="hint">{c.reason}</p>
                {c.words.length > 0 && (
                  <small>{clipArc(candidates[first + i]).note}</small>
                )}
                {c.words.length > 0 &&
                  clipNotes(candidates[first + i]).map((note) => (
                    <small key={note}>{note}</small>
                  ))}
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!c.skipped}
                    disabled={disabled || running}
                    onChange={() =>
                      set(
                        clips.map((item) =>
                          item === c ? { ...c, skipped: !c.skipped } : item,
                        ),
                      )
                    }
                  />{" "}
                  Include in batch
                </label>
                <TrimPick
                  key={String(c.start) + ":" + c.length + ":" + c.preview}
                  clip={c}
                  source={source}
                  disabled={disabled || running}
                  apply={(revision) =>
                    void run("preview", undefined, c, revision)
                  }
                />
                {!!c.checks?.length && (
                  <details>
                    <summary>
                      Check {c.checks.length}{" "}
                      {c.checks.length === 1 ? "moment" : "moments"}
                    </summary>
                    {c.checks.map((check) => (
                      <button
                        type="button"
                        className="secondary small"
                        key={check.message}
                        onClick={(e) => {
                          const video = e.currentTarget
                            .closest("article")
                            ?.querySelector("video");
                          if (video) {
                            video.pause();
                            video.currentTime = check.at;
                            video.scrollIntoView({ block: "nearest" });
                          }
                        }}
                      >
                        {check.at.toFixed(1)}s · {check.message}
                      </button>
                    ))}
                  </details>
                )}
                {c.problem && <p role="alert">{c.problem}</p>}
                <div className={css.row}>
                  <button
                    type="button"
                    className="secondary"
                    disabled={disabled || running}
                    onClick={() => open(c, polishSettings(c, style.current))}
                  >
                    Edit clip
                  </button>
                  {c.hd ? (
                    <a
                      href={c.hd}
                      download={
                        "reel-" +
                        Math.round(c.start) +
                        "s." +
                        (mp4 ? "mp4" : "webm")
                      }
                    >
                      <Download size={15} /> Save HD
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled={disabled || running}
                      onClick={() => void run("hd", undefined, c)}
                    >
                      Render HD
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
          <fieldset disabled={disabled || running} className={css.options}>
            {number < last - first && (
              <button
                type="button"
                className="secondary"
                onClick={() => count(last - first)}
              >
                Show all {last - first} in this batch
              </button>
            )}
            {batch.some((c) => !c.preview) && (
              <button
                type="button"
                className="secondary"
                onClick={() => void run("preview")}
              >
                Build previews
              </button>
            )}
            <select
              aria-label="Reel picks format"
              value={mp4 ? "MP4" : "WebM"}
              onChange={(e) => {
                format(e.target.value === "MP4");
                set(
                  clips.map((c) => {
                    if (c.hd) {
                      URL.revokeObjectURL(c.hd);
                      urls.current.delete(c.hd);
                    }
                    return { ...c, hd: undefined };
                  }),
                );
              }}
            >
              <option>MP4</option>
              <option>WebM</option>
            </select>
            <button
              type="button"
              disabled={batch.every((c) => c.hd)}
              onClick={() => void run("hd")}
            >
              {batch.length === 0
                ? "Select clips to render"
                : "Render " + batch.length + " in HD"}
            </button>
          </fieldset>
          {folders && (
            <div className={css.folder}>
              <strong>
                <Download size={18} /> Export to a folder
              </strong>
              {total > 0 ? (
                <>
                  <progress
                    aria-label="Reels saved"
                    max={total}
                    value={completed}
                  />
                  <small>
                    {completed} of {total} complete · Keep this tab open
                  </small>
                </>
              ) : paused ? (
                <>
                  <p className="hint">
                    Paused after {paused.done} of {paused.clips.length} reels in{" "}
                    {paused.directory.name}. Resume uses the original picks and
                    settings. Keep this tab open.
                  </p>
                  <div className={css.row}>
                    <button
                      type="button"
                      disabled={disabled || running}
                      onClick={() => void saveFolder([], paused)}
                    >
                      Resume export
                    </button>
                    <button
                      type="button"
                      disabled={disabled || running}
                      className="secondary"
                      onClick={() => {
                        resumable(null);
                        fail("");
                      }}
                    >
                      End queue and keep files
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="hint">
                    Save HD {mp4 ? "MP4" : "WebM"} files one at a time in a new
                    subfolder, with SRT files for captioned reels. Keep this tab
                    open. Stopping keeps finished files.
                  </p>
                  <div className={css.row}>
                    <button
                      type="button"
                      disabled={disabled || running || !batch.length}
                      onClick={() => void saveFolder(batch)}
                    >
                      Save this batch ({batch.length})
                    </button>
                    {included.length > batch.length && (
                      <button
                        type="button"
                        className="secondary"
                        disabled={disabled || running}
                        onClick={() => void saveFolder(included)}
                      >
                        Save all included picks ({included.length})
                      </button>
                    )}
                  </div>
                  {included.length > batch.length && (
                    <small>
                      All included picks also saves unpreviewed picks and other
                      batches. Unchecked clips are skipped.
                    </small>
                  )}
                  {receipt && (
                    <>
                      <p role="status">{receipt}</p>
                      <button
                        type="button"
                        className="secondary small"
                        onClick={() => {
                          download(
                            new Blob(
                              [
                                receipt +
                                  "\nTimes refer to each edited video.\n\n" +
                                  summaries.current.join("\n\n"),
                              ],
                              { type: "text/plain;charset=utf-8" },
                            ),
                            "reel-checks.txt",
                          );
                        }}
                      >
                        Download batch checks
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          )}
          <details>
            <summary>
              Improve picks with captions{workspace ? " or Claude" : ""}
            </summary>
            <p className="hint">
              Import subtitles for the full recording to rebuild clips around
              sentence endings. This replaces these previews and HD files.
              Without a compatible local English speech model or subtitles,
              picks use sound and images.
            </p>
            <input
              ref={input}
              type="file"
              hidden
              accept=".srt,.vtt"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void run("scan", file);
              }}
            />
            <button
              type="button"
              disabled={disabled || running}
              className="secondary"
              onClick={() => input.current?.click()}
            >
              Import SRT or VTT
            </button>
            {workspace && (
              <>
                <p className="hint">
                  Send three thumbnails and up to 900 characters of captions per
                  candidate in this batch ({last - first} picks) to Claude for
                  ranking. Video and audio stay here. API charges may apply.
                </p>
                <button
                  type="button"
                  disabled={disabled || running}
                  onClick={() => void run("claude")}
                >
                  Rank with Claude
                </button>
              </>
            )}
          </details>
        </>
      )}
    </section>
  );
}
