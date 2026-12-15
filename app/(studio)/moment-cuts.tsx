"use client";
import { useState, useEffect, useRef } from "react";
import { Sparkles, Download } from "lucide-react";
import { defaults, type Word, type Job } from "@/lib/edit";
import type { Source } from "@/lib/rough-cut";
import type { Draft } from "@/lib/ai/model";
import { moments, momentShots, type Moment } from "@/lib/reel-moments";
import { review, scanLevels } from "@/lib/moment-scan";
import { localCaptions } from "@/lib/local-captions";
import { importSrt } from "@/lib/reel-subtitles";
import { feedback, UserError } from "@/lib/user-error";
import { reportFailure } from "@/lib/failures";
import { render } from "./finish-reel";
import css from "./moment-cuts.module.css";

type Pick = Moment & { preview?: string; hd?: string; problem?: string };
function stamp(n: number) {
  return Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
}
export function polishSettings(c: Moment) {
  return { ...defaults, silence: true, fillers: c.words.length > 0 };
}
export default function MomentCuts({
  source,
  autoRank,
  draft,
  workspace,
  disabled,
  open,
  onBusy,
}: {
  source: Source;
  autoRank: boolean;
  draft: Draft;
  workspace?: string;
  disabled: boolean;
  open: (m: Moment) => void;
  onBusy: (b: boolean) => void;
}) {
  const [clips, set] = useState<Pick[]>([]),
    [status, tell] = useState(""),
    [error, fail] = useState(""),
    [method, label] = useState("Local picks");
  const [number, count] = useState(3),
    [mp4, format] = useState(true);
  const controller = useRef<AbortController | null>(null),
    urls = useRef(new Set<string>()),
    input = useRef<HTMLInputElement>(null);
  const consent = useRef(autoRank);
  const levels = useRef<Float32Array | null>(null);
  const running = !!status;
  const selected = clips.slice(0, number);
  function clear() {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current.clear();
  }
  async function run(
    action: "scan" | "claude" | "hd" | "preview",
    file?: File,
    only?: Pick,
  ) {
    if (controller.current) return;
    const abort = new AbortController(),
      signal = abort.signal;
    controller.current = abort;
    onBusy(true);
    fail("");
    tell("Looking for strong openings…");
    let picks = clips;
    const job = (c: Moment, mode: Job["action"]): Job => ({
      action: mode,
      mp4,
      settings: polishSettings(c),
      scriptless: true,
      draft,
      files: [source.file!],
      shots: momentShots(c),
      focus: 50,
      punch: true,
      words: c.words,
    });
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
        if (!file && "LanguageModel" in globalThis) {
          for (const [i, c] of picks.entries()) {
            tell("Listening on device · " + (i + 1) + " of " + picks.length);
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
        }
        signal.throwIfAborted();
        clear();
        label(file ? "Subtitle-assisted picks" : "Local picks");
        set([...picks]);
      }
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
          picks,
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
          picks = order.map(({ row, title, reason }) => ({
            ...picks[row],
            title,
            reason,
          }));
          set(picks);
          label(useCloud ? "Claude picks" : "On-device AI picks");
        }
      }
      const mode = action === "hd" ? "hd" : "preview";
      const queue = (only ? [only] : picks.slice(0, number)).filter(
        (c) => !c[mode],
      );
      for (const [i, c] of queue.entries()) {
        const message =
          (mode === "hd" ? "Rendering HD" : "Editing preview") +
          " · " +
          (i + 1) +
          " of " +
          queue.length;
        tell(message);
        try {
          const result = await render(job(c, mode), signal, (p) =>
            tell(message + " · " + Math.round(p) + "%"),
          );
          signal.throwIfAborted();
          if (!result.file) throw Error("Missing media");
          const url = URL.createObjectURL(result.file);
          urls.current.add(url);
          picks = picks.map((item) =>
            item === c ? { ...item, [mode]: url, problem: undefined } : item,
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
        </small>
      </div>
      <p className="hint">
        Separate 9:16 edits with tighter pauses, automatic color and a punch-in.
        Check each opening and ending before posting. Picks stay in this tab.
      </p>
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
          <div className={css.grid}>
            {selected.map((c, i) => (
              <article key={c.start}>
                {c.preview || c.hd ? (
                  <video
                    controls
                    playsInline
                    preload="metadata"
                    aria-label={"Reel " + (i + 1)}
                    src={c.preview || c.hd}
                  />
                ) : (
                  <div className={css.placeholder}>
                    {stamp(c.start)} – {stamp(c.start + c.length)}
                  </div>
                )}
                <small>
                  #{i + 1} · {stamp(c.start)} – {stamp(c.start + c.length)}
                  {c.words.length ? " · Captioned" : ""}
                </small>
                <strong>{c.title}</strong>
                <p className="hint">{c.reason}</p>
                {c.problem && <p role="alert">{c.problem}</p>}
                <div className={css.row}>
                  <button
                    type="button"
                    className="secondary"
                    disabled={disabled || running}
                    onClick={() => open(c)}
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
            {number < clips.length && (
              <button
                type="button"
                className="secondary"
                onClick={() => count(clips.length)}
              >
                Show all {clips.length}
              </button>
            )}
            {selected.some((c) => !c.preview) && (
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
              disabled={selected.every((c) => c.hd)}
              onClick={() => void run("hd")}
            >
              Render all {selected.length} in HD
            </button>
          </fieldset>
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
                  candidate to Claude for ranking. Video and audio stay here.
                  API charges may apply.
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
