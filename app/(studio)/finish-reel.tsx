"use client";
import { openingWords } from "@/lib/auto-direction";
import { chooseCues, type Cues } from "@/lib/auto-cues";
import { artKey } from "@/lib/reel-art";
import SoundEffects from "./sound-effects";
import { shotList } from "@/lib/delivery";
import { spokenInserts } from "@/lib/reel-stories";
import CutReview from "./cut-report";
import type { CutReport } from "@/lib/cut-check";
import StyleLab from "./style-lab";
import {
  reelStyle,
  learnedEdits,
  styleHistory,
  recordStyle,
  exportSample,
  ignoredGroups,
} from "@/lib/reel-style";
import { reviewCut } from "@/lib/reel-review";
import { Rate } from "@/app/feedback-center";
import Link from "next/link";
import { queueRecording } from "@/app/recording";
import { reportFailure } from "@/lib/failures";
import { UserError, feedback } from "@/lib/user-error";
import {
  useEffect,
  useState,
  useMemo,
  useRef,
  useImperativeHandle,
  type Ref,
} from "react";
import { localCaptions } from "@/lib/local-captions";
import { CaptionSearch } from "./caption-search";
import { RetakeReview } from "./retake-review";
import { Film, Sparkles, Download } from "lucide-react";
import { beats, type Draft } from "@/lib/ai/model";
import { cutDuration } from "@/lib/reel-timeline";
import {
  quickCutaways,
  cutaways,
  type Source,
  type Shot,
} from "@/lib/rough-cut";
import {
  defaults,
  formats,
  renderSize,
  type Format,
  instructions,
  omitWord,
  type Job,
  type Word,
  type Settings,
} from "@/lib/edit";
import {
  alignTranscript,
  webVtt,
  audioSequence,
  importSrt,
  retimeWords,
} from "@/lib/reel-subtitles";
import type { FinishState } from "@/lib/reel-project";
import { chooseOutput, savePicker, writeToDisk } from "@/lib/disk-render";
import { FontPresets, TypeSample, type FontControls } from "./font-presets";
import fontCss from "./font-presets.module.css";
import { download } from "@/lib/render";

const readIgnored = (key: string) =>
  ignoredGroups.parse(
    JSON.parse(localStorage.getItem(key + ":ignored") ?? "[]"),
  );
export type Monitor = {
  track?: import("@/lib/reel-captions").CaptionTrack;
  hook?: string;
  url?: string;
  progress?: number;
  error?: string;
  speech: boolean;
  filename?: string;
};
export type FinishControls = {
  build: (automatic: boolean) => void;
  cancel: () => void;
  hd: () => void;
  open: (target: "style" | "captions" | "preview" | "export") => void;
};
type Props = {
  monitor?: (value: Monitor) => void;
  fontControls?: FontControls;
  controls: Ref<FinishControls>;
  recordingScope?: string;
  quick: boolean;
  snapshot?: FinishState;
  snapshotRef: Ref<FinishState>;
  sources: Source[];
  shots: Shot[];
  draft: Draft;
  workspace: string;
  focus: number;
  punch: boolean;
  mp4: boolean;
  disabled: boolean;
  onBusy: (value: boolean) => void;
  cloudScenes: boolean;
  transcription: boolean;
};
type Result = {
  report?: CutReport;
  still?: Blob;
  progress?: number;
  error?: string;
  file?: Blob;
  duration?: number;
  srt?: string;
  pcm?: ArrayBuffer;
};
export function render(
  job: Job,
  signal: AbortSignal,
  progress: (p: number) => void,
  writer?: FileSystemWritableFileStream,
) {
  return new Promise<Result>((resolve, reject) => {
    signal.throwIfAborted();
    const unavailable =
      "This browser could not start the render. Retry in a current desktop browser or use Basic vertical export without finishing edits.";
    let worker: Worker;
    try {
      worker = new Worker(new URL("../../lib/reel-worker.ts", import.meta.url));
    } catch {
      reject(new UserError(unavailable));
      return;
    }
    let timer: number;
    let stopped = false;
    const channel = writer ? new MessageChannel() : undefined;
    function stop() {
      stopped = true;
      channel?.port1.close();
      window.clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      worker.terminate();
    }
    function abort() {
      stop();
      reject(Error("Cancelled"));
    }
    function failed() {
      stop();
      reject(new UserError(unavailable));
    }
    function watch() {
      if (stopped) return;
      // Slow encoders may take minutes overall. Only bound inactivity.
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        stop();
        reject(
          new UserError(
            "Rendering stopped responding. Your edit is still here. Retry with the tab open, or try a smaller size.",
          ),
        );
      }, 120_000);
    }
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = (event) => {
      event.preventDefault();
      failed();
    };
    worker.onmessageerror = failed;
    worker.onmessage = ({ data }: MessageEvent<Result>) => {
      if (data.progress !== undefined) {
        watch();
        progress(data.progress);
        return;
      }
      stop();
      if (data.error) reject(new UserError(data.error));
      else resolve(data);
    };
    watch();
    try {
      if (channel && writer) {
        writeToDisk(channel.port1, writer, watch);
        worker.postMessage(job, [channel.port2]);
      } else worker.postMessage(job);
    } catch {
      failed();
    }
  });
}
export default function FinishReel({
  monitor,
  fontControls,
  controls,
  quick,
  recordingScope,
  snapshot,
  snapshotRef,
  sources,
  shots,
  draft,
  workspace,
  focus,
  punch,
  mp4,
  disabled,
  onBusy,
  cloudScenes,
  transcription,
}: Props) {
  const styleKey = recordingScope
    ? "ics:finish:v1:" + recordingScope
    : undefined;
  const memoryKey = styleKey ? styleKey + ":history" : undefined;
  const [protectPauses, protect] = useState(false);
  const fullLimit = quick
    ? Math.max(60, Math.ceil(sources.reduce((sum, s) => sum + s.duration, 0)))
    : defaults.limit;
  const [chosenSettings, configure] = useState<Settings>(() => {
    if (snapshot) return snapshot.settings;
    const initial = quick
      ? {
          ...defaults,
          limit: fullLimit,
          silence: true,
          editorial: true,
          faces: true,
          highlight: false,
        }
      : defaults;
    if (memoryKey && typeof window !== "undefined") {
      try {
        if (localStorage.getItem(memoryKey + ":auto") === "yes") {
          const rows = styleHistory.parse(
            JSON.parse(localStorage.getItem(memoryKey) ?? "[]"),
          );
          const { change } = learnedEdits(rows, readIgnored(memoryKey));
          return { ...initial, ...change, ...(quick ? { speed: 1 } : {}) };
        }
      } catch {
        /* Storage may be blocked. The effect reports read errors. */
      }
    }
    return initial;
  });
  const settings = useMemo(
    () =>
      protectPauses
        ? { ...chosenSettings, silence: false, preservePauses: true }
        : chosenSettings,
    [chosenSettings, protectPauses],
  );
  const hd = renderSize(settings.format, "hd");
  const large = renderSize(settings.format, "4k");
  const [pasted, paste] = useState("");
  const timingStart = useRef<HTMLInputElement>(null);
  const timingEnd = useRef<HTMLInputElement>(null);
  const [command, type] = useState("");
  const [music, load] = useState<File | undefined>(snapshot?.music);
  const musicInput = useRef<HTMLInputElement>(null);
  const [canSave, allowSave] = useState(false);
  const [direct, setDirect] = useState(false);
  useEffect(() => allowSave(typeof savePicker() === "function"), []);
  const [progress, update] = useState(0);
  const [status, tell] = useState("");
  const [error, fail] = useState("");
  const [active, run] = useState<Job["action"] | "align" | "captions">();

  const [result, show] = useState<{
    url: string;
    report?: CutReport;
    still?: Blob;
    filename?: string;
    key: string;
    srt?: string;
    duration: number;
  }>();
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url);
    },
    [result],
  );
  const duration = cutDuration(shots);
  const speechKey = JSON.stringify([
    sources.map((s) => s.url),
    settings.broll ? "narration" : audioSequence(shots),
    duration,
  ]);
  const anchor = { key: speechKey, shots, broll: settings.broll };
  const [transcript, save] = useState<
    (typeof anchor & { words: Word[] }) | undefined
  >(() =>
    snapshot?.words.length ? { ...anchor, words: snapshot.words } : undefined,
  );
  const { words, remapped } = useMemo(() => {
    const remapped =
      quick &&
      transcript &&
      transcript.key !== speechKey &&
      !transcript.broll &&
      !settings.broll
        ? retimeWords(transcript.shots, shots, transcript.words)
        : undefined;
    return {
      remapped,
      words:
        transcript?.key === speechKey ? transcript.words : (remapped ?? []),
    };
  }, [quick, transcript, speechKey, settings.broll, shots]);
  useImperativeHandle(snapshotRef, () => ({
    settings,
    music,
    words,
    art: fontControls?.art,
  }));
  const [previousCuts, rememberCuts] = useState<{
    before: Word[];
    after: Word[];
  }>();
  const timedWords = useRef<HTMLDivElement>(null);
  const [wordIndex, choose] = useState(0);
  const selected = words[wordIndex] ?? words[0];
  function correct(patch: Partial<Word>) {
    save({
      ...anchor,
      words: words.map((w) => (w === selected ? { ...w, ...patch } : w)),
    });
  }
  async function readCaptions(file: File) {
    fail("");
    tell("");
    try {
      if (file.size > 256000)
        throw new UserError("Choose a caption file under 256 KB.");
      const imported = importSrt(await file.text(), duration);
      choose(0);
      save({ ...anchor, words: imported });
      tell("Imported captions. Word timing is estimated within each cue.");
    } catch (e) {
      reportFailure("captions.read", e);
      fail(
        feedback(
          e,
          "Could not read captions. Choose a readable SRT or WebVTT file.",
        ),
      );
    }
  }
  const renderKey = (settings: Settings, words: Word[], style = draft.style) =>
    JSON.stringify([
      speechKey,
      shots,
      draft.lines,
      draft.cuts,
      quick &&
      !words.length &&
      !fontControls?.art.sections.length &&
      !fontControls?.art.hookPhotos?.some(Boolean) &&
      !fontControls?.art.hook.trim()
        ? { ...style, fonts: undefined }
        : style,
      artKey(fontControls?.art),
      mp4,
      settings,
      punch,
      focus,
      music?.name,
      music?.lastModified,
      words,
    ]);
  const key = renderKey(settings, words);
  const recording = words
    .filter((w) => !omitWord(w, settings.fillers))
    .map((w) => w.word.trim())
    .join(" ")
    .trim();
  const notes = reviewCut(words, duration, settings);
  const ready = result?.key === key ? result : null;
  const previewURL = ready?.url,
    filename = ready?.filename;
  const hook = openingWords(
    words.filter((w) => !omitWord(w, settings.fillers)),
  ).join(" ");
  const track = useMemo(
    () =>
      words.length
        ? {
            settings,
            draft,
            scriptless: true,
            words: words.filter((w) => !omitWord(w, settings.fillers)),
          }
        : undefined,
    [words, settings, draft],
  );
  useEffect(() => {
    monitor?.({
      track,
      hook,
      url: previewURL,
      filename,
      progress: active ? progress : undefined,
      error,
      speech: words.length > 0,
    });
  }, [
    monitor,
    track,
    previewURL,
    filename,
    progress,
    active,
    error,
    words.length,
    hook,
  ]);
  const cueCache = useRef<{ key: string; value?: Cues } | undefined>(undefined);
  const commandInput = useRef<HTMLInputElement>(null);
  const captions = useRef<HTMLDetailsElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  // Bring the rendered clip into view if the creator stayed at the output controls.
  useEffect(() => {
    if (!ready || !player.current || !output.current) return;
    const bounds = output.current.getBoundingClientRect();
    if (bounds.bottom > 0 && bounds.top < window.innerHeight) {
      player.current.scrollIntoView({ block: "center" });
    }
  }, [ready]);
  useImperativeHandle(controls, () => ({
    build: (automatic) => {
      if (!disabled && !active) void start("preview", automatic);
    },
    cancel: () => controller.current?.abort(),
    hd: () => {
      if (!disabled && !active) void start("hd");
    },
    open(target) {
      if (disabled || active) return;
      if (target === "captions" && captions.current)
        captions.current.open = true;
      const el =
        target === "style"
          ? commandInput.current
          : target === "captions"
            ? captions.current?.querySelector("summary")
            : target === "preview" && ready
              ? player.current
              : output.current;
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "center" });
      if (target === "preview" && !ready) void start("preview");
    },
  }));
  const eligible = sources.length >= 2 && sources[0].duration >= duration;
  const [past, rememberSettings] = useState<Settings[]>([]);
  function adjust(change: Partial<Settings>) {
    rememberSettings((p) => [...p.slice(-19), settings]);
    configure({
      ...settings,
      ...change,
      ...(change.silence !== undefined
        ? { preservePauses: change.preservePauses ?? !change.silence }
        : {}),
    });
    fail("");
    tell("");
  }
  const [autoStyle, setAutoStyle] = useState(false);
  const [history, setHistory] =
    useState<ReturnType<typeof styleHistory.parse>>();
  const [skip, setSkip] = useState(false);
  const [ignored, setIgnored] = useState<
    ReturnType<typeof ignoredGroups.parse>
  >([]);
  useEffect(() => {
    if (!memoryKey) return;
    const sync = (event?: StorageEvent) => {
      if (event?.key && !event.key.startsWith(memoryKey)) return;
      try {
        protect(localStorage.getItem(memoryKey + ":lockPauses") === "yes");
        const raw = localStorage.getItem(memoryKey);
        setHistory(raw ? styleHistory.parse(JSON.parse(raw)) : undefined);
        setAutoStyle(
          !!raw && localStorage.getItem(memoryKey + ":auto") === "yes",
        );
        setIgnored(raw ? readIgnored(memoryKey) : []);
      } catch (error) {
        reportFailure("video.style", error);
        fail("Couldn’t read editing preferences on this device.");
      }
    };
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [memoryKey]);
  function toggleLearning(enabled: boolean) {
    if (!memoryKey) return;
    try {
      if (enabled) {
        localStorage.setItem(memoryKey, "[]");
        setHistory([]);
      } else {
        localStorage.removeItem(memoryKey);
        setAutoStyle(false);
        localStorage.removeItem(memoryKey + ":auto");
        localStorage.removeItem(memoryKey + ":ignored");
        setHistory(undefined);
      }
      setSkip(false);
      setIgnored([]);
    } catch (error) {
      reportFailure("video.style", error);
      fail("Check browser storage before changing this preference.");
    }
  }
  async function rememberExport(files: File[], exported: Settings) {
    if (!memoryKey || !history || skip) return;
    try {
      const sample = await exportSample(memoryKey, files);
      const raw = localStorage.getItem(memoryKey);
      if (!raw) {
        setHistory(undefined);
        return;
      }
      const rows = styleHistory.parse(JSON.parse(raw));
      const updated = recordStyle(rows, exported, sample);
      localStorage.setItem(memoryKey, JSON.stringify(updated));
      setHistory(updated);
    } catch (error) {
      reportFailure("video.style", error);
      tell("Video exported. Couldn’t update local editing preferences.");
    }
  }
  const learned = learnedEdits(history ?? [], ignored);
  function forgetLatest() {
    if (!memoryKey || !history?.length) return;
    try {
      const raw = localStorage.getItem(memoryKey);
      if (
        !raw ||
        JSON.stringify(styleHistory.parse(JSON.parse(raw))) !==
          JSON.stringify(history)
      ) {
        fail(
          "History changed in another tab. Check the latest export before removing it.",
        );
        return;
      }
      const updated = history.slice(0, -1);
      localStorage.setItem(memoryKey, JSON.stringify(updated));
      setHistory(updated);
      tell(
        "Removed the last example. Your video and current settings are unchanged.",
      );
    } catch (error) {
      reportFailure("video.style", error);
      fail("Couldn’t update editing history on this device.");
    }
  }
  function styleAction(action: "save" | "load" | "remove" | "picks") {
    if (!styleKey) return;
    fail("");
    tell("");
    try {
      if (action === "remove") {
        localStorage.removeItem(styleKey);
        localStorage.removeItem(styleKey + ":picks");
        localStorage.removeItem(styleKey + ":history:lockPauses");
        protect(false);
        toggleLearning(false);
        tell("Saved style removed from this browser.");
      } else if (action === "picks") {
        localStorage.setItem(
          styleKey + ":picks",
          JSON.stringify(reelStyle.parse(settings)),
        );
        tell(
          "Future Reel picks will use this profile’s pacing, color and caption settings in this browser.",
        );
      } else if (action === "save") {
        if (
          localStorage.getItem(styleKey) &&
          !window.confirm("Replace the saved style for this profile?")
        )
          return;
        localStorage.setItem(
          styleKey,
          JSON.stringify(reelStyle.parse(settings)),
        );
        tell("Style saved for this profile on this device.");
      } else {
        const raw = localStorage.getItem(styleKey);
        if (!raw) {
          tell("No saved style yet. Save your current settings first.");
          return;
        }
        adjust(reelStyle.parse(JSON.parse(raw)));
        tell("Style applied. Preview edits to check the result.");
      }
    } catch (error) {
      reportFailure("video.style", error);
      fail(
        "Couldn’t access the saved style. Check browser storage or save a fresh style.",
      );
    }
  }
  function apply() {
    const change = instructions(command);
    if (change.fillers && !words.length) {
      fail(
        "Time a transcript, import captions or transcribe the cut before removing fillers.",
      );
      return;
    }
    if (!Object.keys(change).length) {
      fail(
        "Try “balance my voice”, “keep my natural pauses”, “minimalist captions” or “under 30 seconds”.",
      );
      return;
    }
    adjust(change);
    tell(
      "Applied " +
        Object.entries(change)
          .map(([name, value]) => name + " " + value)
          .join(" · "),
    );
  }
  function downloadCaptions(text: string, format: "srt" | "vtt") {
    const vtt = format === "vtt";
    download(
      new Blob([vtt ? webVtt(text) : text], {
        type: vtt ? "text/vtt" : "application/x-subrip",
      }),
      "edited-captions." + format,
    );
  }
  function exportCaptions(format: "srt" | "vtt") {
    if (ready?.srt) downloadCaptions(ready.srt, format);
    else void start(format);
  }
  async function start(
    mode: Job["action"] | "align" | "captions",
    polish = false,
    style = draft.style,
  ) {
    const action = mode === "align" || mode === "captions" ? "speech" : mode;
    if (controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    onBusy(true);
    run(mode);
    fail("");
    tell("");
    update(0);
    let disk: Awaited<ReturnType<typeof chooseOutput>> | undefined;
    let committed = false;
    try {
      if (action !== "speech" && words.some((w) => !w.word.trim()))
        throw new UserError("Fill in each word before rendering.");
      if (!polish && action !== "speech" && settings.fillers && !words.length)
        throw new UserError(
          "Time a transcript, import captions or transcribe the current cut first, or turn off filler removal.",
        );
      const sequence = settings.broll
        ? quick
          ? quickCutaways(sources, shots)
          : cutaways(sources, shots, beats(draft))
        : shots;
      const files = sources.map((s) => {
        if (!s.file) throw new UserError("Drop your clips again.");
        return s.file;
      });
      if (direct && (action === "hd" || action === "4k")) {
        disk = await chooseOutput(mp4, abort.signal);
      }
      let outputWords = words;
      const outputSettings = polish
        ? {
            ...settings,
            format: "portrait" as const,
            fit: false,
            track: true,
            highlight: settings.highlight,
            grade: settings.grade,
            voiceBalance: true,
            silence: !settings.preservePauses,
            fillers: true,
          }
        : settings;
      if (polish && !words.length) {
        try {
          const audio = await render(
            {
              action: "speech",
              scriptless: quick,
              settings,
              music,
              shots: sequence,
              files,
              words,
              focus,
              punch,
              mp4,
              draft,
            },
            abort.signal,
            (n) => update(n * 0.25),
          );
          if (!audio.pcm)
            throw new UserError(
              "Couldn’t read speech. Import captions or use Preview edits.",
            );
          outputWords = await localCaptions(
            new Int16Array(audio.pcm),
            abort.signal,
          );
          abort.signal.throwIfAborted();
          if (!outputWords.length)
            throw new UserError(
              "No speech found. Import captions or use Preview edits.",
            );
        } catch (error) {
          abort.signal.throwIfAborted();
          reportFailure("video.render", error);
          outputSettings.fillers = false;
          outputWords = [];
        }
      }
      if (
        polish &&
        outputWords.length &&
        outputWords.every((w) => omitWord(w, true))
      )
        throw new UserError("Keep at least one spoken word before polishing.");
      let cues: Cues | undefined;
      if (
        fontControls?.art.automatic &&
        !fontControls.art.sections.length &&
        outputWords.length &&
        (action === "preview" || action === "hd" || action === "4k")
      ) {
        const kept = outputWords.filter(
          (w) => !omitWord(w, outputSettings.fillers),
        );
        const cueKey = JSON.stringify(kept);
        if (cueCache.current?.key !== cueKey)
          cueCache.current = {
            key: cueKey,
            value: await chooseCues(kept, abort.signal),
          };
        abort.signal.throwIfAborted();
        cues = cueCache.current.value;
      }
      const data = await render(
        {
          action,
          cues,
          scriptless: quick,
          settings: outputSettings,
          cover: true,
          music,
          shots:
            settings.broll && quick
              ? (spokenInserts(sources, shots, outputWords) ?? sequence)
              : sequence,
          files,
          words: outputWords,
          focus,
          punch,
          mp4,
          draft: { ...draft, style },
          art: fontControls?.art,
        },
        abort.signal,
        polish && !words.length ? (n) => update(25 + n * 0.75) : update,
        disk?.writer,
      );
      abort.signal.throwIfAborted();
      if (disk) {
        if (!data.duration) throw new UserError("The render did not finish.");
        await disk.writer.close();
        committed = true;
        tell("Saved " + disk.handle.name + " to disk.");
        // The user can revoke read access after a successful save.
        data.file = await disk.handle.getFile().catch(() => undefined);
        if (!data.file) show(undefined);
      }
      if (mode === "align" || mode === "captions") {
        if (!data.pcm)
          throw new UserError("Could not read audio from this cut.");
        const timed =
          mode === "captions"
            ? await localCaptions(new Int16Array(data.pcm), abort.signal)
            : alignTranscript(pasted, new Int16Array(data.pcm));
        choose(0);
        save({ ...anchor, words: timed });
        tell(
          "Timed " +
            timed.length +
            " words on this device. Preview and adjust the estimated timing before trimming.",
        );
      } else if (action === "speech" && data.pcm) {
        const response = await fetch("/api/reels/transcribe", {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
            "X-Workspace": workspace,
          },
          body: data.pcm,
          signal: abort.signal,
        });
        if (!response.ok)
          throw new UserError(
            response.status === 429
              ? "Transcription limit reached. Try again later."
              : "Transcription unavailable. Check your workspace permissions and provider settings.",
          );
        const timed: Word[] = await response.json();
        if (!timed.length)
          throw new UserError("No words detected. Try a clearer recording.");
        choose(0);
        save({ ...anchor, words: timed });
        tell("Speech captions ready. Preview to check the timing.");
      } else if (action === "srt" || action === "vtt") {
        if (!data.srt)
          throw new UserError("No captions available for this cut.");
        downloadCaptions(data.srt, action);
        tell(
          "Exported " +
            action.toUpperCase() +
            " for the edited cut (" +
            data.duration?.toFixed(2) +
            "s).",
        );
      } else if (data.file && data.duration) {
        if (polish) {
          if (!words.length) {
            choose(0);
            save({ ...anchor, words: outputWords });
          }
          configure(outputSettings);
          tell(
            outputWords.length
              ? "Preview ready. Check captions and cuts before rendering HD."
              : "Preview ready without speech cleanup. Paste a transcript or import subtitles in Captions to remove fillers and create weekly drafts.",
          );
        }
        const filename =
          action === "preview" ? undefined : mp4 ? "reel.mp4" : "reel.webm";
        show({
          url: URL.createObjectURL(data.file),
          report: data.report,
          still: data.still,
          filename,
          key: renderKey(outputSettings, outputWords, style),
          srt: data.srt,
          duration: data.duration,
        });
        if (filename && !disk) download(data.file, filename);
      }
      if ((committed || data.file) && (action === "hd" || action === "4k"))
        await rememberExport(files, outputSettings);
    } catch (e) {
      if (
        abort.signal.aborted ||
        (e instanceof DOMException && e.name === "AbortError")
      )
        tell("Canceled. Your edit is unchanged.");
      else {
        reportFailure("video.render", e);
        fail(
          feedback(
            e,
            "Could not finish this export. Keep your edit open, check file permissions and try a smaller size.",
          ),
        );
      }
    } finally {
      if (disk && !committed)
        await disk.writer.abort().catch((error: unknown) => {
          reportFailure("video.cleanup", error);
        });
      controller.current = null;
      run(undefined);
      onBusy(false);
    }
  }
  return (
    <section className="finish-reel fields" aria-label="Finishing tools">
      <div className="row">
        <strong>
          <Sparkles size={16} /> Finish your edit
        </strong>
        <button
          className="secondary"
          disabled={!!active}
          onClick={() => {
            if (
              !window.confirm(
                "Reset finishing settings and remove music and captions from this edit?",
              )
            )
              return;
            rememberSettings([]);
            configure({ ...defaults, limit: fullLimit });
            fail("");
            tell("");
            load(undefined);
            if (musicInput.current) musicInput.current.value = "";
            type("");
            paste("");
            save(undefined);
            show(undefined);
          }}
        >
          Reset edits
        </button>
      </div>
      {!!remapped?.length && (
        <p role="status">
          Captions followed the edited footage. Review words at cut points.
        </p>
      )}
      {transcript && !words.length && (
        <p role="status">
          Audio changed. Undo the cut to recover your captions, or import a new
          transcript. Only active captions are saved.
        </p>
      )}
      <fieldset className="fields" disabled={!!active || disabled}>
        <div className="inset fields">
          <div className="row">
            <strong>Ready for Reels</strong>
            <button type="button" onClick={() => start("preview", true)}>
              <Sparkles size={16} /> Polish & preview
            </button>
          </div>
          <p className="hint">
            Crop to portrait, follow motion, balance audio,{" "}
            {settings.preservePauses
              ? "keep pauses and trim"
              : "trim pauses and"}
            “um” and “uh”, and caption speech.{" "}
            {words.length
              ? "Uses your current captions."
              : "Tries on-device English captions. If unavailable, preview without speech cleanup or import subtitles."}{" "}
            Review before exporting.
          </p>
          {recordingScope &&
            recording.length >= 2 &&
            recording.length <= 50000 && (
              <Link
                className="blue"
                href="/week?recording=1#recording"
                onClick={(e) => {
                  if (
                    disabled ||
                    active ||
                    e.ctrlKey ||
                    e.metaKey ||
                    e.shiftKey ||
                    e.altKey
                  ) {
                    e.preventDefault();
                    return;
                  }
                  queueRecording(recordingScope, recording);
                }}
              >
                Turn kept caption words into a week →
              </Link>
            )}
        </div>
        {styleKey && (
          <details className="panel">
            <summary>My editing style</summary>
            <label className="check">
              <input
                type="checkbox"
                checked={protectPauses}
                disabled={!!active}
                onChange={(e) => {
                  const lock = e.target.checked;
                  try {
                    const storageKey = styleKey + ":history:lockPauses";
                    if (lock) localStorage.setItem(storageKey, "yes");
                    else localStorage.removeItem(storageKey);
                    protect(lock);
                  } catch (error) {
                    reportFailure("video.style", error);
                    fail(
                      "Couldn’t save the pause setting. Allow browser storage and try again.",
                    );
                  }
                }}
              />
              Lock quiet pauses
            </label>
            <p className="hint">
              Keep silence trimming off for this profile in this browser,
              including when using presets, Polish and new Reel picks. Filler
              removal and manual cuts still apply.
            </p>
            <p className="hint">
              Reuse framing, color, speed, pause trimming, voice balance, music
              settings and caption style for this profile. Only settings are
              saved in this browser.
            </p>
            <div className="actions-inline">
              <button
                type="button"
                className="secondary small"
                onClick={() => styleAction("save")}
              >
                Save current style
              </button>
              <button
                type="button"
                className="secondary small"
                onClick={() => styleAction("picks")}
              >
                Use for future Reel picks
              </button>
              <button
                type="button"
                className="secondary small"
                onClick={() => styleAction("load")}
              >
                Apply saved style
              </button>
              <button
                type="button"
                className="secondary small"
                onClick={() => styleAction("remove")}
              >
                Forget style
              </button>
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={!!history}
                onChange={(e) => toggleLearning(e.target.checked)}
              />
              Learn from my exports on this device
            </label>
            <p className="hint">
              Studio compares up to eight HD or 4K exports for this profile.
              Reusing the same set of clips updates one example. A suggestion
              needs at least three exports, agreement from 75% and a match on
              the latest export. Turning learning off clears the history.
            </p>
            {history && memoryKey && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={autoStyle}
                  onChange={(e) => {
                    try {
                      if (e.target.checked)
                        localStorage.setItem(memoryKey + ":auto", "yes");
                      else localStorage.removeItem(memoryKey + ":auto");
                      setAutoStyle(e.target.checked);
                    } catch (error) {
                      reportFailure("video.style", error);
                      fail("Couldn’t save that preference on this device.");
                    }
                  }}
                />
                Start new edits with my usual settings. Reopened projects keep
                their own settings.
              </label>
            )}
            {history && memoryKey && (
              <>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={skip}
                    onChange={(e) => setSkip(e.target.checked)}
                  />
                  Skip learning from this edit while it’s open
                </label>
                <details>
                  <summary>Choose what to apply</summary>
                  <p className="hint">
                    Unchecked settings stay out of automatic and manual
                    suggestions. This edit stays as it is.
                  </p>
                  {ignoredGroups.element.options.map((group) => (
                    <label className="check" key={group}>
                      <input
                        type="checkbox"
                        checked={!ignored.includes(group)}
                        onChange={(e) => {
                          try {
                            const previous = readIgnored(memoryKey).filter(
                              (g) => g !== group,
                            );
                            const next = e.target.checked
                              ? previous
                              : [...previous, group];
                            localStorage.setItem(
                              memoryKey + ":ignored",
                              JSON.stringify(next),
                            );
                            setIgnored(next);
                          } catch (error) {
                            reportFailure("video.style", error);
                            fail(
                              "Couldn’t save these preferences on this device.",
                            );
                          }
                        }}
                      />
                      {group}
                    </label>
                  ))}
                </details>
                {!!history.length && (
                  <details>
                    <summary>
                      Review editing history · {history.length} of 8
                    </summary>
                    {learned.evidence.map((row) => (
                      <p key={row.label}>
                        {row.label} · {row.count} of {history.length}
                      </p>
                    ))}
                    <p className="hint">
                      Latest export · {history.at(-1)?.grade} color ·{" "}
                      {history.at(-1)?.speed}× speed. Removing it keeps the
                      exported file.
                    </p>
                    <button
                      type="button"
                      className="secondary small"
                      onClick={forgetLatest}
                    >
                      Forget last export
                    </button>
                  </details>
                )}
              </>
            )}
            {!!history && (
              <small>
                {history.length} saved ·{" "}
                {learned.labels.length
                  ? learned.labels.join(" · ")
                  : "No consistent preferences yet"}
              </small>
            )}
            {!!learned.labels.length && (
              <button
                type="button"
                className="secondary small"
                onClick={() => adjust(learned.change)}
              >
                Apply usual settings
              </button>
            )}
          </details>
        )}
        {past.length > 0 && (
          <button
            type="button"
            className="secondary small"
            onClick={() => {
              configure(past[past.length - 1]);
              rememberSettings(past.slice(0, -1));
              fail("");
              tell("Previous settings restored. Preview to see this version.");
            }}
          >
            Undo settings change
          </button>
        )}
        {styleKey && (
          <StyleLab
            key={styleKey}
            storageKey={styleKey + ":references"}
            adjust={adjust}
          />
        )}
        <label>
          Edit with text
          <input
            ref={commandInput}
            value={command}
            placeholder="Balance my voice, keep my natural pauses"
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                apply();
              }
            }}
          />
        </label>
        <button
          className="secondary"
          disabled={!command.trim()}
          onClick={apply}
        >
          Apply instructions
        </button>
        <div className="cut-pair">
          <label>
            Output format
            <select
              value={settings.format ?? "portrait"}
              onChange={(e) => adjust({ format: e.target.value as Format })}
            >
              {Object.entries(formats).map(([key, f]) => (
                <option value={key} key={key}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Framing
            <select
              value={settings.fit ? "fit" : "fill"}
              onChange={(e) => adjust({ fit: e.target.value === "fit" })}
            >
              <option value="fill">Fill frame · crop edges</option>
              <option value="fit">Fit entire video · dark bars</option>
            </select>
          </label>
          <label>
            Look
            <select
              value={settings.grade}
              onChange={(e) =>
                adjust({ grade: e.target.value as Settings["grade"] })
              }
            >
              {["auto", "natural", "cinematic", "bright"].map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label>
            Transitions
            <select
              value={settings.transition}
              onChange={(e) =>
                adjust({ transition: e.target.value as Settings["transition"] })
              }
            >
              {["auto", "cut", "fade"].map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label>
            Playback speed
            <select
              value={settings.speed}
              onChange={(e) => adjust({ speed: +e.target.value })}
            >
              {[0.8, 0.95, 1, 1.05, 1.08, 1.1, 1.2, 1.5].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
          <label>
            {quick && settings.limit >= fullLimit
              ? "Full length"
              : `Limit · ${settings.limit}s`}
            <input
              type="range"
              min="1"
              max={fullLimit}
              value={settings.limit}
              onChange={(e) => adjust({ limit: +e.target.value })}
            />
          </label>
        </div>
        {(
          [
            [
              "editorial",
              "Natural edit · steadier framing, softer color and room for pauses",
            ],
            [
              "voiceBalance",
              "Balance voice · soften rumble, even out speech and lower music under dialogue",
            ],
            ["roomReduction", "Reduce steady room noise between phrases"],
            ["track", "Follow movement and detail"],
            ["faces", "Prioritize a face · on this device"],
            ["highlight", "Highlight words as they play"],
            ["silence", "Trim quiet pauses"],
            ["broll", "Auto B-roll over first take narration"],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="check">
            <input
              type="checkbox"
              disabled={
                k === "silence"
                  ? protectPauses
                  : k === "faces"
                    ? !!settings.fit || !settings.track
                    : k === "track" && settings.fit
              }
              checked={
                k === "faces"
                  ? !!settings.faces && settings.track && !settings.fit
                  : k === "track" && settings.fit
                    ? false
                    : !!settings[k]
              }
              onChange={(e) => adjust({ [k]: e.target.checked })}
            />
            {label}
          </label>
        ))}
        <SoundEffects settings={settings} adjust={adjust} />
        <label>
          Caption placement
          <select
            value={settings.captionZone ?? "lower"}
            onChange={(e) =>
              adjust({ captionZone: e.target.value as Settings["captionZone"] })
            }
          >
            <option value="lower">Lower third</option>
            <option value="middle">Center</option>
            <option value="upper">Upper third</option>
          </select>
        </label>
        {settings.faces && settings.track && !settings.fit && (
          <p className="hint">
            Keeps a visible front-facing person in frame. With several people,
            use the horizontal focus to guide the first choice. If no face is
            found, the crop follows movement.{" "}
            <a href="/licenses/opencv.txt" target="_blank" rel="noopener">
              OpenCV model license ↗
            </a>
          </p>
        )}
        {settings.editorial && !settings.highlight && (
          <p className="hint">
            Captions follow the rhythm of your sentences. Natural edit keeps
            quiet words with timestamps when trimming pauses.
          </p>
        )}
        {settings.broll && (
          <p className="hint">
            {eligible
              ? quick
                ? "The first clip supplies the voice. With timed captions, name extra clips after spoken details (like coffee-grinder.mp4) to match them to the narration. Otherwise, cutaways alternate by shot."
                : "The first clip supplies the voice. Setup and Example use cutaways."
              : "Drop a first take at least " +
                duration +
                " seconds long and one or more extra clips."}
          </p>
        )}
        <details ref={captions}>
          <summary>Speech captions & filler removal</summary>
          <p className="hint">
            English auto-captions use an installed browser audio model. Audio
            stays here. Check the words and timing before exporting. Starting
            replaces the current captions.
          </p>
          <button
            className="secondary"
            type="button"
            onClick={() => start("captions")}
          >
            Auto-caption on this device
          </button>
          <label>
            Paste transcript
            <textarea
              rows={3}
              maxLength={20000}
              placeholder="Paste the words in playback order"
              value={pasted}
              onChange={(e) => paste(e.target.value)}
            />
          </label>
          <p className="hint">
            Estimate word timing from pauses in the original cut. This runs on
            your device and replaces existing captions.
          </p>
          <div className="actions-inline">
            <button
              type="button"
              className="secondary"
              disabled={!pasted.trim()}
              onClick={() => start("align")}
            >
              Time words to audio
            </button>
            {!quick && (
              <button
                type="button"
                className="secondary"
                onClick={() => paste(draft.lines.join(" "))}
              >
                Use script text
              </button>
            )}
          </div>
          {transcription && (
            <>
              <p className="hint">
                Transcribe sends up to 60 seconds of unmixed cut audio to
                OpenAI. Usage may incur charges. Only send audio you have
                permission to share.
              </p>
              {duration > 60 && (
                <p className="hint">
                  For longer recordings, use on-device captions or import
                  subtitles.
                </p>
              )}
              <button
                disabled={duration > 60}
                className="secondary"
                onClick={() => start("speech")}
              >
                Send audio & transcribe
              </button>
            </>
          )}
          <label>
            Import SRT or WebVTT from this device
            <input
              type="file"
              accept=".srt,.vtt"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void readCaptions(file);
              }}
            />
          </label>
          <p className="hint">
            Use timestamps for the original cut before cleanup. Review estimated
            word timing before trimming audio.
          </p>
          {words.length > 0 && (
            <>
              <details>
                <summary>Suggested B-roll shots</summary>
                <p className="hint">
                  Times follow the original cut. Add supporting footage to match
                  these lines. Keep personal details off screen.
                </p>
                {shotList(words).length ? (
                  shotList(words).map((r) => (
                    <p key={r.at}>
                      <strong>
                        {r.at.toFixed(1)}s · “{r.line}”
                      </strong>
                      <br />
                      {r.tip}
                    </p>
                  ))
                ) : (
                  <p>
                    No clear visual cues yet. Look for a place, action or result
                    you can show.
                  </p>
                )}
              </details>
              {words.length > 1 && (
                <RetakeReview
                  cloud={
                    cloudScenes &&
                    words.length <= 500 &&
                    words.every((w) => w.word.trim()) &&
                    words.map((w) => w.word).join(" ").length <= 5000
                  }
                  key={JSON.stringify([speechKey, words])}
                  words={words}
                  workspace={workspace}
                  apply={(next) => {
                    rememberCuts({ before: words, after: next });
                    save({ ...anchor, words: next });
                    tell("Suggested cuts applied. Preview before exporting.");
                    fail("");
                  }}
                />
              )}
              {previousCuts?.after === words && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    save({ ...anchor, words: previousCuts.before });
                    rememberCuts(undefined);
                    tell("Restored your previous word choices.");
                  }}
                >
                  Undo suggested cuts
                </button>
              )}
              <CaptionSearch
                key={speechKey}
                words={words}
                fillers={settings.fillers}
                selected={words.indexOf(selected)}
                select={(index) => {
                  choose(index);
                  timedWords.current?.children[index]?.scrollIntoView({
                    block: "nearest",
                  });
                }}
                apply={(next) => save({ ...anchor, words: next })}
              />
              <div
                ref={timedWords}
                className="transcript"
                aria-label="Timed words"
              >
                {words.map((w, i) => (
                  <button
                    type="button"
                    key={i}
                    aria-pressed={w === selected}
                    title={w.start.toFixed(2) + "s"}
                    onClick={() => choose(i)}
                  >
                    {omitWord(w, settings.fillers) ? (
                      <del>{w.word || "…"}</del>
                    ) : (
                      w.word || "…"
                    )}
                  </button>
                ))}
              </div>
              <label>
                Correct word · {selected.start.toFixed(2)}–
                {selected.end.toFixed(2)}s
                <input
                  maxLength={100}
                  value={selected.word}
                  onChange={(e) =>
                    correct({ word: e.target.value.replace(/\s+/g, " ") })
                  }
                />
              </label>
              <div
                className="caption-timing"
                key={JSON.stringify([
                  speechKey,
                  wordIndex,
                  selected.start,
                  selected.end,
                ])}
              >
                <label>
                  Start (seconds)
                  <input
                    type="number"
                    step="0.001"
                    min={0}
                    max={duration}
                    ref={timingStart}
                    defaultValue={selected.start.toFixed(3)}
                  />
                </label>
                <label>
                  End (seconds)
                  <input
                    type="number"
                    step="0.001"
                    min={0}
                    max={duration}
                    ref={timingEnd}
                    defaultValue={selected.end.toFixed(3)}
                  />
                </label>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    const i = words.indexOf(selected);
                    const min = words[i - 1]?.end ?? 0,
                      max = words[i + 1]?.start ?? duration;
                    const start = Math.max(
                        min,
                        timingStart.current!.valueAsNumber,
                      ),
                      end = Math.min(max, timingEnd.current!.valueAsNumber);
                    if (
                      !(start < end) ||
                      timingStart.current!.valueAsNumber < min - 0.00051 ||
                      timingEnd.current!.valueAsNumber > max + 0.00051
                    ) {
                      fail(
                        "Keep this word between " +
                          min.toFixed(3) +
                          "s and " +
                          max.toFixed(3) +
                          "s, with the end after the start.",
                      );
                      return;
                    }
                    correct({ start, end });
                    fail("");
                    tell("Word timing updated.");
                  }}
                >
                  Set timing
                </button>
              </div>
              <label>
                Audio and picture
                <select
                  value={selected.decision ?? "auto"}
                  onChange={(e) =>
                    correct({
                      decision:
                        e.target.value === "auto"
                          ? undefined
                          : (e.target.value as Word["decision"]),
                    })
                  }
                >
                  <option value="auto">Follow cleanup settings</option>
                  <option value="keep">Keep this word</option>
                  <option value="cut">Cut this word</option>
                </select>
              </label>
              <p className="hint">
                Crossed-out words are removed from audio, picture and captions.
                The original footage stays intact.
              </p>
              <button
                className="secondary"
                onClick={() => {
                  save(undefined);
                  adjust({ fillers: false });
                }}
              >
                {quick ? "Remove speech captions" : "Use script captions"}
              </button>
            </>
          )}
          <label className="check">
            <input
              type="checkbox"
              disabled={!words.length && !settings.fillers}
              checked={settings.fillers}
              onChange={(e) => adjust({ fillers: e.target.checked })}
            />
            Remove detected “um” and “uh”
          </label>
        </details>
        <details>
          <summary>Music & beat sync</summary>
          <label>
            Music file
            <input
              type="file"
              accept="audio/*"
              ref={musicInput}
              onChange={(e) => {
                load(e.target.files?.[0]);
                show(undefined);
              }}
            />
          </label>
          {music && (
            <>
              <label>
                {music.name} · Music volume · {settings.volume}%
                <input
                  type="range"
                  value={settings.volume}
                  onChange={(e) => adjust({ volume: +e.target.value })}
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={settings.musicSync}
                  onChange={(e) => adjust({ musicSync: e.target.checked })}
                />
                Align nearby cuts to music
              </label>
              {settings.musicSync && (
                <p className="hint">
                  Timed speech stays in sync. Music can move cutaways and cuts
                  between shots without timed speech.
                </p>
              )}
              <button
                className="secondary"
                onClick={() => {
                  load(undefined);
                  if (musicInput.current) musicInput.current.value = "";
                  show(undefined);
                }}
              >
                Remove music
              </button>
            </>
          )}
        </details>
        <details className="panel">
          <summary>
            Before export ·{" "}
            {notes.length ? notes.length + " to review" : "Timing review"}
          </summary>
          {notes.length ? (
            <ul className="list-disc pl-5">
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          ) : (
            <p>No obvious timing issues in the transcript.</p>
          )}
          <p className="hint">
            Preview the cut with sound. Check names, framing and the final
            sentence.
          </p>
        </details>
        {canSave && (
          <label className="check">
            <input
              type="checkbox"
              checked={direct}
              onChange={(e) => setDirect(e.target.checked)}
            />
            Save directly to disk
          </label>
        )}
        {canSave && direct && (
          <p className="hint">
            Choose a new file when you render. Video writes in small chunks to
            reduce memory use. Keep your original footage separate.
          </p>
        )}
        <div
          className="actions-inline"
          ref={output}
          tabIndex={-1}
          role="group"
          aria-label="Preview and export"
        >
          <button className="secondary" onClick={() => start("preview")}>
            <Film size={16} />
            Preview edits
          </button>
          <button onClick={() => start("hd")}>Render HD</button>
          <button onClick={() => start("4k")}>
            <Download size={16} />
            {large.width === 3840 || large.height === 3840
              ? "Render 4K"
              : "Render 2×"}
          </button>
        </div>
        {(words.length > 0 || !quick) && (
          <div className="actions-inline">
            <button
              type="button"
              className="secondary"
              onClick={() => exportCaptions("srt")}
            >
              Download edited SRT
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => exportCaptions("vtt")}
            >
              Download WebVTT
            </button>
          </div>
        )}
      </fieldset>
      <p className="hint">
        HD {hd.width} × {hd.height} ·{" "}
        {large.width === 3840 || large.height === 3840 ? "4K" : "2×"}{" "}
        {large.width} × {large.height}.{" "}
        {settings.fit
          ? "Fit keeps the full image and skips tracking and punch-ins. "
          : ""}
        Background rendering uses this device. Keep the tab open.{" "}
        {words.length
          ? "Speech captions"
          : quick
            ? "No captions"
            : "Script captions"}{" "}
        · {mp4 ? "MP4" : "WebM"} · Speed changes affect pitch.
      </p>
      {active && (
        <div role="status" className="render-progress">
          <span>
            {progress >= 99
              ? "Finishing export"
              : active === "hd" || active === "4k"
                ? "Rendering video"
                : active === "preview"
                  ? "Building preview"
                  : "Preparing captions"}
          </span>
          <progress aria-label="Render progress" max={100} value={progress} />
          <button
            className="secondary"
            onClick={() => controller.current?.abort()}
          >
            Cancel {active} · {progress}%
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      {ready && (
        <>
          {recordingScope && <Rate area="Edited reel" />}
          <div
            className={fontCss.result}
            style={{ maxWidth: hd.width >= hd.height ? 640 : 330 }}
          >
            <video
              className="footage cut-source"
              style={{
                aspectRatio: hd.width + "/" + hd.height,
                objectFit: "contain",
                maxWidth: hd.width >= hd.height ? 640 : 330,
              }}
              aria-label="Edited reel"
              ref={player}
              src={ready.url}
              controls
              playsInline
            />
            {fontControls &&
              !words.length &&
              !ready.filename &&
              !fontControls.art.sections.length &&
              !fontControls.art.hook.trim() &&
              fontControls.value !== "Sans" && <TypeSample {...fontControls} />}
          </div>
          {fontControls && !ready.filename && (
            <FontPresets
              {...fontControls}
              captioned={words.length > 0}
              apply={(fonts) => {
                if (draft.style.fonts === fonts || disabled || active) return;
                fontControls.apply(fonts);
                if (
                  words.length ||
                  fontControls.art.sections.length ||
                  fontControls.art.hook.trim()
                )
                  void start("preview", false, { ...draft.style, fonts });
              }}
            />
          )}
          <div className="actions-inline">
            <span>{ready.duration.toFixed(2)}s · Edited cut</span>
            {ready.filename && (
              <a href={ready.url} download={ready.filename} className="blue">
                Download again
              </a>
            )}
          </div>
          {ready.report && (
            <CutReview
              key={ready.url}
              player={player}
              report={ready.report}
              still={ready.still}
              palette={draft.style.palette}
              fonts={draft.style.fonts}
              title={
                recording
                  ? recording.split(/\s+/).slice(0, 7).join(" ")
                  : quick
                    ? ""
                    : draft.lines[0]
              }
            />
          )}
        </>
      )}
    </section>
  );
}
