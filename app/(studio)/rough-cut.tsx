"use client";
import layout from "./art-controls.module.css";
import Storyboard, { ReferencePanel, type ReelReference } from "./storyboard";
import { applyPrompt } from "@/lib/reference-reel";
import { artKey, initialArt, type Art, palettes } from "@/lib/reel-art";
import { ArtControls, HookCanvas } from "./art-controls";
import { TypeSample, type FontControls } from "./font-presets";
import fontCss from "./font-presets.module.css";
import { reportFailure } from "@/lib/failures";
import { useEffect, useRef, useState, useReducer } from "react";
import { draftSignature } from "@/lib/reconcile-draft";
import { useEditExit } from "./use-edit-exit";
import { takeFootage, type IncomingClips } from "../footage";
import {
  Film,
  Scissors,
  Upload,
  SlidersHorizontal,
  Captions,
  Play,
  Download,
} from "lucide-react";
import { alternateCut } from "@/lib/rough-cut";
import { cutDuration, history, historyFor, inOrder } from "@/lib/reel-timeline";
import {
  CopyConflict,
  localProject,
  revisionOf,
  projectKey,
  restoreProject,
  type FinishState,
} from "@/lib/reel-project";
import { beats, editable, type Draft } from "@/lib/ai/model";
import {
  matchScenes,
  SceneRequestError,
  montageBeats,
  quickPlan,
  plan,
  scan,
  type Source,
  type Shot,
} from "@/lib/rough-cut";
import css from "./cut-tools.module.css";
import MomentCuts from "./moment-cuts";
import { momentShots } from "@/lib/reel-moments";
import FinishReel, { type Monitor, type FinishControls } from "./finish-reel";
import { download } from "@/lib/render";
import { openBackup, packReel } from "@/lib/reel-backup";
import { encode } from "@/lib/reel";

export default function RoughCut({
  setup,
  account,
  quick = false,
  draft,
  userId,
  reelId,
  restoreDraft,
  draftDirty,
  disabled,
  workspace,
  cloudScenes,
  transcription,
  onBusy,
}: {
  account?: string;
  quick?: boolean;
  setup?: import("react").ReactNode;
  draftDirty: boolean;
  userId: string;
  reelId: string;
  restoreDraft: (d: Draft) => void;
  workspace: string;
  cloudScenes: boolean;
  transcription: boolean;
  onBusy: (value: boolean) => void;
  draft: Draft;
  disabled: boolean;
}) {
  const [sources, setSources] = useState<Source[]>([]);
  const [timeline, edit] = useReducer(history, [], historyFor);
  const { shots, selected } = timeline.current;
  const duration = cutDuration(shots);
  const dragged = useRef<number | null>(null);
  const [dropIndex, markDrop] = useState<number>();
  const sourcePlayer = useRef<HTMLVideoElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const controls = useRef<FinishControls>(null);
  const gallery = useRef<HTMLDivElement>(null);
  const [version, bump] = useState(0);
  const stylePanel = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const reveal = useRef(false);
  useEffect(() => {
    if (reveal.current && toolbar.current && sources.length) {
      reveal.current = false;
      (stylePanel.current ?? gallery.current ?? toolbar.current).scrollIntoView(
        { block: "start" },
      );
    }
  }, [sources]);
  useEffect(() => {
    const row = strip.current;
    const item = row?.children[selected];
    if (!row || !item) return;
    const bounds = row.getBoundingClientRect(),
      card = item.getBoundingClientRect();
    if (card.left < bounds.left || card.right > bounds.right)
      row.scrollLeft +=
        card.left - bounds.left - (bounds.width - card.width) / 2;
  }, [selected]);
  const [splitAt, split] = useState<number>();
  const [snapshot, setSnapshot] = useState<FinishState>();
  const finish = useRef<FinishState | null>(null);
  const storageKey = projectKey(
    userId,
    workspace,
    reelId,
    quick ? account : undefined,
  );
  const [revision, setRevision] = useState<string | null>(null);
  const exists = revision !== null;
  const [changedElsewhere, setChangedElsewhere] = useState(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const [notice, notify] = useState("");
  const [storageBusy, storing] = useState(false);
  useEffect(() => {
    let live = true;
    localProject(storageKey)
      .then((found) => {
        if (live) setRevision(revisionOf(found));
      })
      .catch((failure: unknown) => {
        reportFailure("cut.restore", failure);
        if (live) notify("Device storage unavailable. Export before leaving.");
      });
    // Cross-tab notices protect the unsaved-changes prompt, even before
    // another write is attempted. The database checks every write independently.
    try {
      const updates = new BroadcastChannel("ics-reel:" + storageKey);
      channel.current = updates;
      updates.onmessage = () => {
        saved.current = undefined;
        setChangedElsewhere(true);
        notify(
          "The device copy changed in another tab. Download a backup to keep your open edit.",
        );
      };
    } catch {
      // Some browsers allow IndexedDB but disable BroadcastChannel.
    }
    return () => {
      channel.current?.close();
      channel.current = null;
      live = false;
    };
  }, [storageKey]);
  const [task, run] = useState("");
  const { message, script, timing } = timeline.current.plan ?? {};
  const [error, fail] = useState("");
  const [drag, highlight] = useState(false);
  const [progress, update] = useState(0);
  const [focus, frame] = useState(50);
  const [advanced, expand] = useState(false);
  const [monitor, monitorEdit] = useState<Monitor>({ speech: false });
  const queuePreview = useRef(false);
  const [punch, zoom] = useState(!!quick);
  const [mp4, format] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const backupInput = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [incoming, receive] = useState<IncomingClips>();
  const acceptFootage = useRef<() => void>(() => {});
  // Keep the event listener current without reattaching it during every render.
  useEffect(() => {
    acceptFootage.current = () => {
      const queued = takeFootage([workspace, userId, account].join(":"));
      if (!queued) return;
      if (queued.action === "restore") {
        if (!busy && !disabled && !controller.current) void device("restore");
        return;
      }
      // Only the Home shortcut may start local analysis immediately. Never replace an open edit.
      if (
        queued.action === "arrange" &&
        !sources.length &&
        !busy &&
        !disabled &&
        !controller.current
      ) {
        void arrange(queued.files, false, queued.brief, true);
      } else receive(queued);
    };
  });
  useEffect(() => {
    if (!quick || userId === "guest") return;
    let live = true;
    function listen() {
      if (live) acceptFootage.current();
    }
    // Let mount cleanup finish before consuming the single-use handoff.
    queueMicrotask(listen);
    window.addEventListener("studio-footage", listen);
    return () => {
      live = false;
      window.removeEventListener("studio-footage", listen);
    };
  }, [workspace, userId, account, quick]);
  const input = useRef<HTMLInputElement>(null);
  const times = beats(draft);
  const brief =
    quick && draft.caption.startsWith("Brief:")
      ? draft.caption.slice(6).trim()
      : "";
  const sceneKey = quick ? brief : JSON.stringify(draft.lines);
  const key = times.map((b) => b.end).join(",");
  const stale = timing !== key;
  const shot = shots[selected];
  const clip = shot && sources[shot.source];
  const [rendering, setRendering] = useState(false);
  const [autoRank, chooseRank] = useState(false);
  const [picksFor, setPicksFor] = useState("");
  const [reviewURL, reviewNext] = useState("");
  const [finding, setFinding] = useState(false);
  const busy = !!task || rendering || storageBusy || finding;
  const [sample, editSample] = useState("");
  const [reference, setReference] = useState<ReelReference>();
  const boardDrawer = useRef<HTMLDetailsElement>(null);
  const [art, setArt] = useState<Art>(
    quick
      ? {
          ...initialArt,
          animation: "Typewriter",
          color: "Champagne",
          automatic: true,
        }
      : initialArt,
  );
  function changeArt(next: Art) {
    setArt(next);
    if (art.color !== next.color)
      restoreDraft({
        ...draft,
        style: { ...draft.style, palette: [...palettes[next.color]] },
      });
  }
  function applyPreset(next: Art, fonts: FontControls["value"]) {
    setArt(next);
    restoreDraft({
      ...draft,
      style: { ...draft.style, fonts, palette: [...palettes[next.color]] },
    });
  }
  const fontControls: FontControls = {
    art,
    value: draft.style.fonts,
    sample,
    edit: editSample,
    disabled: busy || disabled,
    apply: (fonts) =>
      restoreDraft({ ...draft, style: { ...draft.style, fonts } }),
  };
  useEffect(() => {
    if (queuePreview.current && shot && !busy && !stale && controls.current) {
      queuePreview.current = false;
      controls.current.build(!!art.automatic);
    }
  }, [shot, busy, stale, art.automatic]);
  const playing = task === "Preview" || task === "Export";
  // Seek the existing player while scrubbing. Remounting for every frame reloads the file.
  useEffect(() => {
    const v = sourcePlayer.current;
    if (!v || shot?.start === undefined || !v.readyState) return;
    v.pause();
    v.currentTime = shot.start;
  }, [shot?.start, selected, clip?.url, playing]);
  useEffect(() => onBusy(busy), [busy, onBusy]);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(
    () => () => sources.forEach((s) => URL.revokeObjectURL(s.url)),
    [sources],
  );
  const saved = useRef<
    { sources: Source[]; draft: string; cut: string; music?: File } | undefined
  >(undefined);
  function signature(
    state: FinishState | null,
    sequence: Shot[],
    x: number,
    zoom: boolean,
    mp4: boolean,
  ) {
    return JSON.stringify([
      sequence,
      x,
      zoom,
      mp4,
      state?.settings,
      state?.words,
      artKey(state?.art),
    ]);
  }
  function unsaved() {
    if (!sources.length) return false;
    const last = saved.current;
    return (
      !last ||
      sources !== last.sources ||
      last.music !== finish.current?.music ||
      last.draft !== draftSignature(draft) ||
      last.cut !== signature(finish.current, shots, focus, punch, mp4)
    );
  }
  useEditExit(() => draftDirty || unsaved(), quick, userId === "guest");
  async function device(
    action: "write" | "restore" | "remove" | "backup" | "import",
    file?: File,
  ) {
    if (busy) return;
    if (
      action === "write" &&
      !exists &&
      userId === "guest" &&
      !window.confirm(
        "Save the original footage and edits in this browser? Anyone using this browser profile can open the guest copy.",
      )
    )
      return;
    if (
      action === "write" &&
      exists &&
      !window.confirm("Replace the saved copy of this reel on this device?")
    )
      return;
    if (
      (action === "restore" || action === "import") &&
      (sources.length || draftDirty) &&
      !window.confirm(
        action === "import"
          ? "Replace the open edit and script with this backup? The saved device copy will stay unchanged."
          : "Replace the open edit and script with this device copy?",
      )
    )
      return;
    if (
      action === "remove" &&
      !window.confirm(
        "Delete the saved copy from this browser? The open edit will stay in this tab.",
      )
    )
      return;
    storing(true);
    fail("");
    notify("");
    try {
      if (action === "write" || action === "backup") {
        if (!finish.current || stale) throw Error();
        const baseline = {
          sources,
          draft: draftSignature(draft),
          cut: signature(finish.current, shots, focus, punch, mp4),
          music: finish.current.music,
        };
        const project = {
          version: 1 as const,
          saved: Date.now(),
          draft: editable.parse(draft),
          shots,
          focus,
          punch,
          mp4,
          finish: finish.current,
          sources: sources.map(({ name, file, duration, samples }) => ({
            name,
            file,
            duration,
            samples,
          })),
        };
        if (action === "backup") {
          download(
            packReel(project, quick),
            (quick ? "quick-cut-" : "scripted-reel-") +
              project.saved +
              ".icsreel",
          );
          notify(
            "Backup download started. Check your downloads before leaving.",
          );
          return;
        }
        const stored = await localProject(storageKey, {
          expected: revision,
          project,
        });
        setRevision(revisionOf(stored));
        setChangedElsewhere(false);
        channel.current?.postMessage(null);
        saved.current = baseline;
        notify(
          "Device copy saved at " +
            new Date().toLocaleTimeString() +
            ". Save again after further edits.",
        );
      } else if (action === "remove") {
        await localProject(storageKey, { expected: revision, project: null });
        setChangedElsewhere(false);
        channel.current?.postMessage(null);
        saved.current = undefined;
        setRevision(null);
        notify("Device copy deleted.");
      } else {
        const { data, draft: restored } =
          action === "import" && file
            ? await openBackup(file, draft, quick, begin("Checking backup"))
            : await restoreProject(storageKey, draft, quick);
        if (action === "restore") {
          setRevision(revisionOf(data));
          setChangedElsewhere(false);
        }
        const reopened = data.sources.map((s) => ({
          ...s,
          url: URL.createObjectURL(s.file!),
        }));
        saved.current =
          action === "import"
            ? undefined
            : {
                sources: reopened,
                draft: draftSignature(restored),
                cut: signature(
                  data.finish,
                  data.shots,
                  data.focus,
                  data.punch,
                  data.mp4,
                ),
                music: data.finish.music,
              };
        reveal.current = quick;
        setSources(reopened);
        setSnapshot(data.finish);
        const savedArt = data.finish.art ?? initialArt;
        setArt(
          savedArt.customFont && !savedArt.hookFont
            ? { ...savedArt, hookFont: restored.style.fonts }
            : savedArt,
        );
        frame(data.focus);
        zoom(data.punch);
        format(data.mp4);
        edit({
          type: "load",
          shots: data.shots,
          plan: {
            timing: beats(restored)
              .map((b) => b.end)
              .join(","),
            script: "",
            message:
              action === "import"
                ? "Restored from a backup."
                : "Restored from this browser.",
          },
        });
        split(undefined);
        restoreDraft(restored);
        notify(
          action === "import"
            ? "Backup opened. Save on device to keep a browser copy."
            : "Opened the device copy from " +
                new Date(data.saved).toLocaleString() +
                ".",
        );
      }
    } catch (error) {
      if (!controller.current?.signal.aborted) reportFailure("cut.save", error);
      if (error instanceof CopyConflict) {
        setRevision(error.latest);
        setChangedElsewhere(false);
        saved.current = undefined;
        fail(error.message);
        return;
      }
      fail(
        action === "import"
          ? controller.current?.signal.aborted
            ? "Restore canceled."
            : "Could not open this backup. Check the file and use the same editor it came from. Your edit is unchanged."
          : action === "backup"
            ? "Could not create a backup. Check the script, captions and media."
            : action === "write"
              ? "Could not save. Check browser storage space and draft fields."
              : "Could not access the device copy. Your open edit is unchanged.",
      );
    } finally {
      if (action === "import") {
        controller.current = null;
        run("");
      }
      storing(false);
    }
  }
  function begin(label: string) {
    const abort = new AbortController();
    controller.current = abort;
    run(label);
    fail("");
    update(0);
    return abort.signal;
  }
  async function arrange(
    files?: File[],
    cloud = false,
    briefText = brief,
    handoff = false,
  ) {
    if (controller.current || rendering || storageBusy || finding) return;
    if (
      files &&
      (!files.length ||
        files.length > 10 ||
        files.some((f) => !f.type.startsWith("video/")))
    ) {
      fail("Choose 1 to 10 video files.");
      return;
    }
    if (
      unsaved() &&
      !window.confirm(
        files
          ? "Replace the current footage and unsaved edits?"
          : "Rebuild the cut? Use Undo cut to return to this edit. Captions may need retiming.",
      )
    )
      return;
    const signal = begin("Scanning");
    const urls: string[] = [];
    try {
      const next = files ? [] : sources;
      for (const file of files ?? []) {
        run("Scanning clip " + (next.length + 1) + " of " + files!.length);
        const url = URL.createObjectURL(file);
        urls.push(url);
        next.push({ ...(await scan(url, file.name, signal)), file });
      }
      signal.throwIfAborted();
      const fullTake =
        quick &&
        files !== undefined &&
        !cloud &&
        !handoff &&
        files !== incoming?.files;
      run(
        cloud
          ? "Matching scenes with Claude"
          : quick
            ? "Arranging footage"
            : "Matching scenes",
      );
      const picks =
        fullTake || (quick && !cloud && !briefText && next.length === 1)
          ? undefined
          : await matchScenes(
              next,
              quick ? montageBeats(times, briefText) : times,
              AbortSignal.any([
                signal,
                AbortSignal.timeout(cloud ? 50000 : 20000),
              ]),
              cloud ? workspace : undefined,
            ).catch((error: unknown) => {
              if (cloud && error instanceof SceneRequestError) throw error;
              return undefined;
            });
      signal.throwIfAborted();
      if (cloud && !picks) {
        fail(
          "Claude couldn’t match the scenes. Your cut is unchanged. Check the script and try again later.",
        );
        return;
      }
      const cut = fullTake
        ? inOrder(next.map((source) => source.duration))
        : quick
          ? quickPlan(next, times, picks?.picks, picks?.directions, !!briefText)
          : plan(next, times, picks?.picks, picks?.directions);
      if (files && quick && briefText !== brief)
        restoreDraft({ ...draft, caption: "Brief:" + briefText });
      reveal.current = !!files && quick;
      if (files && quick) {
        monitorEdit({ speech: false });
        queuePreview.current =
          !advanced && !autoRank && fullTake && cut.length > 0;
      }
      setSources(next);
      split(undefined);
      notify("");
      if (files) {
        reviewNext(
          autoRank && next.length === 1 && next[0].duration >= 60
            ? next[0].url
            : "",
        );
        chooseRank(false);
        saved.current = undefined;
        setSnapshot(undefined);
      }
      urls.length = 0;
      edit({
        type: files ? "load" : "rebuild",
        shots: cut,
        plan: {
          timing: key,
          script: picks ? (quick ? briefText.trim() : sceneKey) : "",
          message: fullTake
            ? "Full footage in recording order. Choose Build timed cut for a shorter edit."
            : picks
              ? (cloud ? "Claude" : "On-device AI") +
                " matched scenes and suggested framing, color and transitions."
              : quick
                ? next.length === 1 && !briefText
                  ? "Single take in recording order."
                  : briefText
                    ? cloudScenes
                      ? "Local cut ready. Choose Edit with Claude to apply your brief."
                      : "AI matching unavailable. Used clarity, exposure and variety instead of the brief."
                    : "Montage based on clarity, exposure and variety."
                : "Visual cut based on clarity, exposure and variety. On-device AI matching unavailable.",
        },
      });
    } catch (error) {
      if (!signal.aborted) reportFailure("cut.match", error);
      if (error instanceof SceneRequestError) {
        fail(error.message + " Your cut is unchanged.");
      } else if (!signal.aborted)
        fail(
          "Could not read the footage. Try a playable MP4 or WebM at least half a second long.",
        );
    } finally {
      urls.forEach((url) => URL.revokeObjectURL(url));
      controller.current = null;
      run("");
    }
  }
  async function play(exporting: boolean) {
    if (controller.current || rendering || storageBusy || finding) return;
    if (
      exporting &&
      mp4 &&
      (typeof MediaRecorder === "undefined" ||
        !MediaRecorder.isTypeSupported(
          "video/mp4;codecs=avc1.42E028,mp4a.40.2",
        ))
    ) {
      fail(
        "For MP4 on this device, use Render HD under Finish your edit. For basic export, uncheck Export MP4.",
      );
      return;
    }
    const signal = begin(exporting ? "Export" : "Preview");
    const sequence = shots.map((s) => ({ ...s, url: sources[s.source].url }));
    try {
      await encode(
        sequence[0].url,
        draft,
        sequence[0].start,
        update,
        signal,
        focus,
        punch,
        mp4,
        sequence,
        exporting ? undefined : canvas.current!,
        quick,
      );
    } catch (failure) {
      if (!signal.aborted) reportFailure("cut.process", failure);
      if (!signal.aborted)
        fail(
          "Playback failed. Keep this tab visible and use a browser that can play your clips and record WebM.",
        );
    } finally {
      controller.current = null;
      run("");
    }
  }
  function change(
    patch: Partial<Pick<Shot, "start" | "source">>,
    drag = false,
  ) {
    edit({ type: "change", patch, drag });
  }
  function move(from: number, to: number) {
    edit({ type: "move", from, to });
    split(undefined);
    fail("");
  }
  function swap(index: number) {
    if (quick) return move(selected, index);
    if (!shots[index]) return;
    if (
      sources[shot.source].duration < shots[index].length ||
      sources[shots[index].source].duration < shot.length
    ) {
      fail(
        "One clip is too short for the other slot. Split the longer shot first.",
      );
      return;
    }
    fail("");
    edit({ type: "swap", index, durations: sources.map((s) => s.duration) });
    split(undefined);
  }
  const repeats = shots.some((s, i) =>
    shots
      .slice(0, i)
      .some(
        (p) =>
          p.source === s.source &&
          Math.min(s.start + s.length, p.start + p.length) -
            Math.max(s.start, p.start) >
            0.01,
      ),
  );
  return (
    <div className={"fields " + css.editor}>
      {incoming && (
        <div className="inset fields">
          <strong>
            {incoming.files.length} clips ready · {incoming.files[0].name}
          </strong>
          <div className="actions-inline">
            <button
              disabled={busy}
              onClick={() => {
                void arrange(incoming.files, false, incoming.brief);
                receive(undefined);
              }}
            >
              Build rough cut
            </button>
            <button className="secondary" onClick={() => receive(undefined)}>
              Remove clips
            </button>
          </div>
        </div>
      )}
      <input
        ref={input}
        hidden
        type="file"
        accept="video/*"
        multiple
        aria-label="Select footage"
        disabled={busy}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) void arrange(files);
        }}
      />
      {quick ? (
        <>
          <div
            className={layout.area + " cut-drop"}
            ref={stylePanel}
            data-drag={drag}
            onDragOver={(e) => {
              e.preventDefault();
              if (!busy) highlight(true);
            }}
            onDragLeave={(e) => {
              if (!(
                e.relatedTarget instanceof Node &&
                e.currentTarget.contains(e.relatedTarget)
              ))
                highlight(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              highlight(false);
              if (!busy) void arrange(Array.from(e.dataTransfer.files));
            }}
          >
            <ArtControls
              boardDuration={duration}
              record={() => camera.current?.click()}
              preset={applyPreset}
              reference={
                <ReferencePanel
                  current={reference}
                  update={setReference}
                  disabled={busy || disabled}
                  active={
                    !!reference &&
                    art.animation === reference.style.animation &&
                    art.color === reference.style.palette &&
                    art.customFont === true &&
                    art.hookFont === reference.style.font &&
                    draft.style.fonts === reference.style.font
                  }
                  speech={monitor.speech}
                  addCaptions={() => {
                    expand(true);
                    requestAnimationFrame(() =>
                      controls.current?.open("captions"),
                    );
                  }}
                  apply={({ font, palette, animation }, prompt) => {
                    const sections = prompt
                      ? applyPrompt(prompt, art.sections, art.sections.length)
                      : art.sections;
                    if (
                      prompt &&
                      art.sections.length &&
                      !window.confirm(
                        "Replace section timing, placement and effects? Your text and photos stay in order.",
                      )
                    )
                      return false;
                    applyPreset(
                      {
                        ...art,
                        color: palette,
                        sections,
                        editorialCards: palette === "Lemon light",
                        animation,
                        customFont: true,
                        hookFont: font,
                        hookLayout: undefined,
                      },
                      font,
                    );
                    return true;
                  }}
                  review={() => {
                    const drawer = boardDrawer.current;
                    if (drawer) {
                      drawer.open = true;
                      drawer.scrollIntoView({
                        block: "start",
                        behavior: "smooth",
                      });
                    }
                  }}
                />
              }

              monitor={
                shot
                  ? advanced
                    ? { ...monitor, error: undefined }
                    : monitor
                  : undefined
              }
              cancel={() => controls.current?.cancel()}
              download={() => controls.current?.hd()}
              showCaptions={() => {
                expand(true);
                requestAnimationFrame(() => controls.current?.open("captions"));
              }}

              {...fontControls}
              changeArt={changeArt}
              opening={shots[0] && sources[shots[0].source]?.url}
              timelineStart={shots
                .slice(0, selected)
                .reduce((sum, item) => sum + item.length, 0)}
              openingStart={shots[0]?.start ?? 0}
              openingLength={shots[0]?.length ?? 3}
              clip={clip?.url}
              start={shot?.start ?? 0}
              focus={focus}
              onPreview={
                shot && !stale
                  ? () => controls.current?.build(false)
                  : undefined
              }
              upload={
                <button
                  type="button"
                  className={layout.upload}
                  aria-disabled={busy}
                  onClick={() => {
                    if (!busy) input.current?.click();
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!busy) highlight(true);
                  }}
                  onDragLeave={() => highlight(false)}
                  onDrop={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    highlight(false);
                    void arrange(Array.from(e.dataTransfer.files));
                  }}
                >
                  <Upload size={sources.length ? 16 : 26} />
                  <strong>
                    {sources.length
                      ? "Replace footage"
                      : "Drop a clip or choose a video"}
                  </strong>
                  {!sources.length && (
                    <small>Up to 10 clips · Full footage in order</small>
                  )}
                </button>
              }
            />
          </div>
          <details ref={boardDrawer} className={layout.drawer}>
            <summary>
              <span className={layout.num}>4</span>Storyboard{" "}
              <small>
                {art.sections.length
                  ? art.sections.length + " sections"
                  : "Images, timing & motion graphics"}
              </small>
            </summary>
            {quick && (
              <Storyboard
                reference={reference}
                updateReference={setReference}
                track={monitor.track}
                {...{ shots, sources, focus }}
                {...fontControls}
                changeArt={changeArt}
                seconds={duration || draft.duration}
                brief={brief}
                transcript={() =>
                  finish.current?.words
                    .filter((w) => w.decision !== "cut")
                    .map((w) => w.word)
                    .join(" ") ?? ""
                }
              />
            )}
          </details>
          <section className={layout.finishBar}>
            <h3 className={layout.step}>
              <span>5</span>Preview & export
            </h3>
            {shot ? (
              <div>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy || disabled || stale}
                  onClick={() => {
                    stylePanel.current?.scrollIntoView({ block: "start" });
                    controls.current?.build(false);
                  }}
                >
                  Preview reel
                </button>
                <button
                  type="button"
                  disabled={busy || disabled || stale}
                  onClick={() => {
                    expand(true);
                    requestAnimationFrame(() =>
                      controls.current?.open("export"),
                    );
                  }}
                >
                  Export options
                </button>
              </div>
            ) : (
              <small>Add footage to preview and export.</small>
            )}
          </section>
        </>
      ) : (
        <>
          {" "}
          <button
            type="button"
            className={
              "cut-drop" +
              (drag ? " over" : "") +
              (shot ? " " + css.compact : "")
            }
            aria-disabled={busy}
            onClick={() => {
              if (!busy) input.current?.click();
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!busy) highlight(true);
            }}
            onDragLeave={() => highlight(false)}
            onDrop={(e) => {
              e.preventDefault();
              highlight(false);
              void arrange(Array.from(e.dataTransfer.files));
            }}
          >
            <Upload size={22} />
            <strong>
              {sources.length
                ? "Replace footage"
                : "Drop videos here or choose files"}
            </strong>
            {!shot && (
              <small>
                Up to 10 clips · Automatic rough cut · On this device
              </small>
            )}
          </button>
          <div className="camera-capture">
            <input
              hidden
              ref={camera}
              type="file"
              capture="user"
              accept="video/*"
              aria-label="Record footage"
              disabled={busy}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void arrange([file]);
              }}
            />
            <button
              className="secondary"
              type="button"
              disabled={busy}
              onClick={() => camera.current?.click()}
            >
              {sources.length
                ? "Replace with a new recording"
                : "Record a video"}
            </button>
          </div>
        </>
      )}{" "}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {task && (
        <div className="row">
          <span role="status">
            {task} {playing ? progress + "%" : ""}
          </span>
          <button
            className="secondary"
            onClick={() => controller.current?.abort()}
          >
            Cancel
          </button>
        </div>
      )}
      {quick && (
        <button
          type="button"
          className={layout.more}
          aria-label="Advanced editing"
          aria-expanded={advanced}
          onClick={() => expand(!advanced)}
        >
          Advanced editing & project backups
          <span aria-hidden="true">{advanced ? "−" : "+"}</span>
        </button>
      )}
      <div style={{ display: quick && !advanced ? "none" : "contents" }}>
        {quick &&
          sources.length === 1 &&
          sources[0].file &&
          sources[0].duration >= 60 && (
            <>
              {picksFor === sources[0].url || reviewURL === sources[0].url ? (
                <div ref={gallery} style={{ scrollMarginTop: 80, minWidth: 0 }}>
                  <MomentCuts
                    styleScope={
                      userId === "guest"
                        ? undefined
                        : JSON.stringify([userId, workspace, account])
                    }
                    signedIn={userId !== "guest"}
                    key={sources[0].url}
                    autoRank={reviewURL === sources[0].url}
                    source={sources[0]}
                    draft={draft}
                    workspace={cloudScenes ? workspace : undefined}
                    disabled={busy || disabled}
                    onBusy={setFinding}
                    open={(c, settings) => {
                      if (
                        !window.confirm(
                          "Open this clip in the timeline? It replaces the current timeline and caption edits. Your Reel picks stay here.",
                        )
                      )
                        return;
                      setSnapshot({ settings, words: c.words });
                      bump((v) => v + 1);
                      frame(50);
                      zoom(true);
                      split(undefined);
                      notify("");
                      fail("");
                      edit({
                        type: "load",
                        shots: momentShots(c),
                        plan: {
                          timing: key,
                          script: "",
                          message: "Reel pick · " + c.title,
                        },
                      });
                      expand(true);
                      requestAnimationFrame(() =>
                        toolbar.current?.scrollIntoView({ block: "start" }),
                      );
                    }}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  className="secondary"
                  disabled={busy || disabled}
                  onClick={() => setPicksFor(sources[0].url)}
                >
                  Find clips in this recording
                </button>
              )}
            </>
          )}
        {quick && cloudScenes && (
          <label className="check">
            <input
              type="checkbox"
              checked={autoRank}
              disabled={busy}
              onChange={(e) => chooseRank(e.target.checked)}
            />
            Rank my next long video with Claude. Sends three thumbnails and up
            to 900 caption characters per candidate. API charges may apply.
          </label>
        )}
        {quick && (
          <>
            {" "}
            <div className={layout.options}>
              {setup}{" "}
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!art.automatic}
                  disabled={busy}
                  onChange={(e) =>
                    changeArt({ ...art, automatic: e.target.checked })
                  }
                />
                Automatic hook and accents
              </label>
              <div className="camera-capture">
                <input
                  hidden
                  ref={camera}
                  type="file"
                  capture="user"
                  accept="video/*"
                  aria-label="Record footage"
                  disabled={busy}
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (file) void arrange([file]);
                  }}
                />
                <button
                  className="secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => camera.current?.click()}
                >
                  {sources.length
                    ? "Replace with a new recording"
                    : "Record a video"}
                </button>
              </div>
            </div>
          </>
        )}
        {(exists || changedElsewhere || shot) && (
          <div className="device-copy">
            <div className="actions-inline">
              {shot && (
                <button
                  className="secondary"
                  disabled={busy || disabled || stale}
                  onClick={() => device("write")}
                >
                  Save on device
                </button>
              )}
              {(exists || changedElsewhere) && (
                <>
                  <button
                    disabled={busy}
                    className="secondary"
                    onClick={() => device("restore")}
                  >
                    Open saved cut
                  </button>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => device("remove")}
                  >
                    Delete local copy
                  </button>
                </>
              )}
            </div>
            <p className="hint">
              Stores footage, edits, captions and music in this browser. Avoid
              shared devices. Clearing site data removes the saved copy.
            </p>
          </div>
        )}
        <details className="device-copy">
          <summary>Project backup</summary>
          <p className="hint">
            The unencrypted .icsreel file includes all original footage, even
            scenes you cut, plus music, script, captions and edits. Keep it
            private. Open it in {quick ? "Quick cut" : "a scripted reel"} on
            this or another device. Files stay local.
          </p>
          <div className="actions-inline">
            {shot && (
              <button
                type="button"
                className="secondary"
                disabled={busy || disabled || stale}
                onClick={() => device("backup")}
              >
                Download backup
              </button>
            )}
            <button
              type="button"
              className="secondary"
              disabled={busy || disabled}
              onClick={() => backupInput.current?.click()}
            >
              Open backup
            </button>
            <input
              ref={backupInput}
              hidden
              type="file"
              accept=".icsreel"
              aria-label="Choose reel backup"
              disabled={busy || disabled}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void device("import", file);
              }}
            />
          </div>
        </details>
        {shot && (
          <>
            <div
              role="group"
              aria-label="Edit your reel"
              ref={toolbar}
              className={css.tools}
            >
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  strip.current
                    ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
                    ?.focus({ preventScroll: true });
                  strip.current?.scrollIntoView({ block: "start" });
                }}
              >
                <Scissors size={17} />
                Trim
              </button>
              {(
                [
                  ["style", "Style", SlidersHorizontal],
                  ["captions", "Captions", Captions],
                  ["preview", "Preview", Play],
                  ["export", "Export", Download],
                ] as const
              ).map(([target, label, Icon]) => (
                <button
                  key={target}
                  type="button"
                  disabled={busy || stale || disabled}
                  className={target === "preview" ? css.play : undefined}
                  onClick={() => {
                    sourcePlayer.current?.pause();
                    controls.current?.open(target);
                  }}
                >
                  <Icon size={17} />
                  {label}
                </button>
              ))}
            </div>
            <div className={css.desk}>
              <div className="row">
                <strong className={css.count}>
                  <Scissors size={16} /> {shots.length}{" "}
                  {shots.length === 1 ? "shot" : "shots"} ·{" "}
                  {duration.toFixed(2)}s
                </strong>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => arrange()}
                >
                  {quick ? "Build timed cut" : "Rebuild cut"}
                </button>
              </div>
              <p className="hint">
                {script && script !== sceneKey
                  ? quick
                    ? "Brief changed. Rebuild to match it."
                    : "Script changed. Rebuild to match the new lines."
                  : message}{" "}
                {repeats ? "Some footage repeats. " : ""}Rebuilding replaces
                manual trims. Save on device before leaving.
              </p>
              {cloudScenes && (
                <details>
                  <summary>Edit with Claude</summary>
                  <p className="hint">
                    Send one small frame from the start, middle and end of each
                    clip and {quick ? "the editing brief" : "five script lines"}{" "}
                    to Claude (Anthropic). Provider charges may apply. Full
                    videos stay on this device. Use Undo cut and Redo cut to
                    compare edits without sending frames again.
                  </p>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => arrange(undefined, true)}
                  >
                    Send frames to Claude
                  </button>
                </details>
              )}
              {stale && (
                <p role="alert">
                  Timing changed. Rebuild the cut to sync your shots.
                </p>
              )}
              {quick && (
                <div className="actions-inline">
                  <button
                    className="secondary"
                    disabled={busy || stale}
                    onClick={() => {
                      edit({
                        type: "order",
                        durations: sources.map((s) => s.duration),
                      });
                      split(undefined);
                      fail("");
                    }}
                  >
                    Restore full footage
                  </button>
                  <span className="hint">
                    Use each clip once, in full. Drag a shot to move it or use
                    the buttons below.
                  </span>
                </div>
              )}
              <div
                ref={strip}
                className="cut-strip"
                aria-label="Shots in playback order"
              >
                {shots.map((s, i) => {
                  const source = sources[s.source];
                  const sample = source.samples.reduce((a, b) =>
                    Math.abs(a.time - s.start - s.length / 2) <
                    Math.abs(b.time - s.start - s.length / 2)
                      ? a
                      : b,
                  );
                  return (
                    <button
                      key={i}
                      aria-pressed={selected === i}
                      draggable={quick && !busy}
                      className={dropIndex === i ? "drop-target" : undefined}
                      onDragStart={(e) => {
                        if (!quick || busy) return;
                        dragged.current = i;
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", String(i + 1));
                      }}
                      onDragOver={(e) => {
                        if (dragged.current === null || busy) return;
                        e.preventDefault();
                        markDrop(i);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragged.current !== null && !busy)
                          move(dragged.current, i);
                        dragged.current = null;
                        markDrop(undefined);
                      }}
                      onDragEnd={() => {
                        dragged.current = null;
                        markDrop(undefined);
                      }}
                      disabled={busy}
                      onClick={() => {
                        edit({ type: "select", index: i });
                        split(undefined);
                      }}
                      title={source.name}
                    >
                      <span
                        style={{ backgroundImage: "url(" + sample.image + ")" }}
                      />
                      {quick ? "#" + (i + 1) : times[s.beat].name} ·{" "}
                      {+s.length.toFixed(2)}s
                    </button>
                  );
                })}
              </div>
              <div className={css.monitor}>
                <div className={fontCss.stage}>
                  <canvas
                    className="footage cut-player"
                    hidden={!playing}
                    ref={canvas}
                    aria-label="Reel playback"
                  />
                  {!playing && (
                    <video
                      className="footage cut-source"
                      ref={sourcePlayer}
                      playsInline
                      controls
                      src={clip.url}
                      key={clip.url}
                      aria-label={"Source shot " + (selected + 1)}
                      onLoadedMetadata={(e) => {
                        e.currentTarget.currentTime = shot.start;
                      }}
                      onPlay={(e) => {
                        if (
                          e.currentTarget.currentTime >=
                            shot.start + shot.length ||
                          e.currentTarget.currentTime < shot.start
                        )
                          e.currentTarget.currentTime = shot.start;
                      }}
                      onTimeUpdate={(e) => {
                        if (
                          e.currentTarget.currentTime >=
                          shot.start + shot.length
                        )
                          e.currentTarget.pause();
                      }}
                      style={{ objectPosition: focus + "% center" }}
                    />
                  )}
                  {quick && art.hook.trim() ? (
                    <HookCanvas overlay value={draft.style.fonts} art={art} />
                  ) : (
                    quick &&
                    draft.style.fonts !== "Sans" && (
                      <TypeSample {...fontControls} />
                    )
                  )}
                </div>
                {quick && (
                  <p className="hint" aria-live="polite">
                    Shot {selected + 1} of {shots.length} ·{" "}
                    {cutDuration(shots.slice(0, selected)).toFixed(2)}–
                    {cutDuration(shots.slice(0, selected + 1)).toFixed(2)}s ·{" "}
                    {clip.name}
                  </p>
                )}
              </div>
              {quick && (
                <details>
                  <summary>Try another cut</summary>
                  <p className="hint">
                    Start again from the original footage. Sequential follows
                    recording order, Highlights selects clear frames, and Fast
                    montage changes shots at least every 1.5 seconds. Review
                    speech and caption timing. Undo restores the previous cut.
                  </p>
                  <div className="actions-inline">
                    {(
                      ["Sequential", "Highlights", "Fast montage"] as const
                    ).map((style) => (
                      <button
                        type="button"
                        key={style}
                        disabled={busy}
                        className="secondary"
                        onClick={() => {
                          const alternative = alternateCut(
                            sources,
                            times,
                            style,
                          );
                          if (!alternative.length || alternative.length > 256) {
                            fail("Try a shorter target length.");
                            return;
                          }
                          split(undefined);
                          fail("");
                          notify("");
                          edit({
                            type: "rebuild",
                            shots: alternative,
                            plan: {
                              timing: key,
                              script: "",
                              message:
                                style +
                                " · Local edit. Review audio and captions.",
                            },
                          });
                        }}
                      >
                        {style}
                      </button>
                    ))}
                  </div>
                </details>
              )}
              <div className={css.adjust}>
                <button
                  className="secondary"
                  disabled={busy || !timeline.past.length}
                  onClick={() => {
                    edit({ type: "undo" });
                    fail("");
                    split(undefined);
                  }}
                >
                  Undo cut
                </button>
                <button
                  className="secondary"
                  disabled={busy || !timeline.future.length}
                  onClick={() => {
                    edit({ type: "redo" });
                    fail("");
                    split(undefined);
                  }}
                >
                  Redo cut
                </button>
                <button
                  className="secondary"
                  disabled={busy || !selected}
                  onClick={() => swap(selected - 1)}
                >
                  {quick ? "Move earlier" : "Swap earlier"}
                </button>
                <button
                  className="secondary"
                  disabled={busy || selected === shots.length - 1}
                  onClick={() => swap(selected + 1)}
                >
                  {quick ? "Move later" : "Swap later"}
                </button>
                {quick && (
                  <>
                    <button
                      className="secondary"
                      disabled={
                        busy ||
                        shots.length >= 256 ||
                        duration + shot.length > 60.0000001
                      }
                      onClick={() => {
                        edit({ type: "duplicate" });
                        split(undefined);
                      }}
                    >
                      Duplicate shot
                    </button>
                    <button
                      className="secondary"
                      disabled={busy || duration - shot.length < 0.249999}
                      onClick={() => {
                        edit({ type: "delete" });
                        split(undefined);
                      }}
                    >
                      Delete shot
                    </button>
                  </>
                )}
              </div>
              <fieldset disabled={busy} className="fields">
                <label>
                  {quick
                    ? "Source for shot " + (selected + 1)
                    : "Shot " + (selected + 1) + " · " + times[shot.beat].text}
                  <select
                    value={shot.source}
                    onChange={(e) =>
                      change({ source: +e.target.value, start: 0 })
                    }
                  >
                    {sources.map((s, i) => (
                      <option
                        key={i}
                        value={i}
                        disabled={s.duration < shot.length}
                      >
                        {i + 1}. {s.name} ({s.duration.toFixed(1)}s)
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Trim start · {shot.start.toFixed(2)}s
                  <input
                    type="range"
                    min={0}
                    step="any"
                    max={Math.max(0, clip.duration - shot.length)}
                    value={shot.start}
                    onChange={(e) => change({ start: +e.target.value }, true)}
                    onPointerUp={() => edit({ type: "release" })}
                    onPointerCancel={() => edit({ type: "release" })}
                    onKeyUp={() => edit({ type: "release" })}
                    onBlur={() => edit({ type: "release" })}
                  />
                </label>
                {shot.length >= 0.5 && shots.length < 256 && (
                  <div className="cut-pair">
                    <label>
                      Split at {(splitAt ?? shot.length / 2).toFixed(2)}s
                      <input
                        type="range"
                        min=".25"
                        max={shot.length - 0.25}
                        step="any"
                        value={splitAt ?? shot.length / 2}
                        onChange={(e) => {
                          const at = +e.target.value;
                          split(at);
                          const video = sourcePlayer.current;
                          if (video) {
                            video.pause();
                            video.currentTime = shot.start + at;
                          }
                        }}
                      />
                    </label>
                    <button
                      className="secondary"
                      onClick={() => {
                        edit({ type: "split", at: splitAt ?? shot.length / 2 });
                        split(undefined);
                      }}
                    >
                      Split shot
                    </button>
                    {quick && (
                      <>
                        <button
                          className="secondary"
                          onClick={() => {
                            edit({
                              type: "split",
                              at: splitAt ?? shot.length / 2,
                              keep: "before",
                            });
                            split(undefined);
                          }}
                        >
                          Keep before split
                        </button>
                        <button
                          className="secondary"
                          onClick={() => {
                            edit({
                              type: "split",
                              at: splitAt ?? shot.length / 2,
                              keep: "after",
                            });
                            split(undefined);
                          }}
                        >
                          Keep after split
                        </button>
                      </>
                    )}
                  </div>
                )}
                <label>
                  Horizontal focus · {focus}%
                  <input
                    type="range"
                    value={focus}
                    onChange={(e) => frame(+e.target.value)}
                  />
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={punch}
                    onChange={(e) => zoom(e.target.checked)}
                  />{" "}
                  {art.automatic && !art.sections.length
                    ? "Punch in on emphasis"
                    : "Punch in on beats 2 and 4"}
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={mp4}
                    onChange={(e) => format(e.target.checked)}
                  />{" "}
                  Export MP4 (requires H.264)
                </label>
                <details>
                  <summary>
                    Basic vertical export without finishing edits
                  </summary>
                  <div className="actions-inline">
                    <button
                      className="secondary"
                      disabled={stale || disabled}
                      onClick={() => play(false)}
                    >
                      <Film size={16} /> Preview cut
                    </button>
                    <button
                      disabled={stale || disabled}
                      onClick={() => play(true)}
                    >
                      Export {+duration.toFixed(2)}s reel
                    </button>
                  </div>
                </details>
              </fieldset>
            </div>
            <FinishReel
              monitor={quick ? monitorEdit : undefined}
              fontControls={quick ? fontControls : undefined}
              recordingScope={
                userId === "guest"
                  ? undefined
                  : JSON.stringify([userId, workspace, account])
              }
              controls={controls}
              quick={quick}
              key={JSON.stringify([
                userId,
                workspace,
                account,
                sources[0]?.url,
                version,
              ])}
              snapshot={snapshot}
              snapshotRef={finish}
              sources={sources}
              shots={shots}
              draft={draft}
              workspace={workspace}
              transcription={transcription}
              cloudScenes={cloudScenes}
              mp4={mp4}
              focus={focus}
              punch={punch}
              disabled={!!task || storageBusy || stale || disabled || finding}
              onBusy={setRendering}
            />
          </>
        )}
      </div>
    </div>
  );
}
