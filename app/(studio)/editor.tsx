"use client";
import { beatRole, previewStyle, typefaces } from "@/lib/typefaces";
import TemplatePicker from "@/app/carousel-templates";
import DeckDirection from "./deck-direction";
import EditorialReview from "./editorial-review";
import { editorialDesk } from "@/lib/editorial-desk";
import { violations, type Rules } from "@/lib/writing-rules";
import { editorialChecks } from "@/lib/editorial-checks";
import HookPicker from "./hook-picker";
import ForecastPanel from "./forecast-panel";
import { CompareVersion, Delivery, SlideReview, Replace } from "./draft-polish";
import ArtDirection from "./art-direction";
import { Rate } from "@/app/feedback-center";
import { reportFailure, withReference } from "@/lib/failures";
import CustomerPicker from "@/app/customer-picker";
import type { Choice } from "@/lib/customers";
import { CreateButton } from "../launch";
import WritingAssistant from "./writing-assistant";
import { packageText } from "@/lib/week";
import { IntentChip } from "@/app/intent-chip";
import { useEffect, useRef, useState, useTransition } from "react";
import RoughCut from "./rough-cut";
import Link from "next/link";
import { beats, paths, editable, check } from "@/lib/ai/model";
import { draw, picture, download, exportSlides, subtitles } from "@/lib/render";
import { saveDraft, listPhotos } from "./create";
import {
  arrange,
  arrangeLayouts,
  slideDefaults,
  edit,
  savedEdit,
  startEdits,
  step,
  type SlideAction,
} from "@/lib/draft-edits";
import sequence from "./sequence.module.css";
import {
  Download,
  ArrowUp,
  ArrowDown,
  Copy,
  Plus,
  Trash2,
  Undo2,
  Redo2,
} from "lucide-react";
import {
  draftSignature,
  reconcileDraft,
  withCurrent,
  type Revision,
} from "@/lib/reconcile-draft";
import { useEditExit } from "./use-edit-exit";
export default function Editor({
  previous,
  rules,
  customers,
  id,
  userId,
  ai,
  account,
  manager,
  item,
  revisions,
  cloudScenes,
  transcription,
  images: initialImages,
}: {
  id: string;
  userId: string;
  previous: string[];
  rules: Rules;
  customers: Choice[];
  ai: boolean;
  account?: string;
  manager: boolean;
  item: Revision & { review: string; id: string; scheduledFor: Date | null };
  revisions: Revision[];
  cloudScenes: boolean;
  transcription: boolean;
  images: { id: string; label: string }[];
}) {
  const [images, setImages] = useState(initialImages);
  const [refreshing, refresh] = useTransition();
  const [cutBusy, setCutBusy] = useState(false);
  const [auto, automatic] = useState(true);
  const [history, record] = useState(() =>
      withCurrent({ version: item.version, data: item.data }, revisions),
    ),
    [scheduled, schedule] = useState(item.scheduledFor),
    [latest, conflict] = useState<Revision & { scheduledFor: Date | null }>(),
    [timeline, update] = useState(() => startEdits(item.data)),
    [selected, go] = useState(0),
    [busy, wait] = useState(false),
    [exportStatus, setExportStatus] = useState(""),
    [error, say] = useState(""),
    [broken, fail] = useState(false),
    [clip, load] = useState("");
  const d = timeline.data,
    i = Math.min(selected, d.lines.length - 1);
  function set(data: typeof d, group = "") {
    const at = Date.now();
    update((s) => edit(s, data, group, at));
  }
  function moveSlide(index: number, action: SlideAction) {
    const result = arrange(d.lines, index, action);
    if (!result) return;
    set({
      ...d,
      lines: result.lines,
      style: { ...d.style, layouts: arrangeLayouts(d, index, action) },
    });
    go(result.index);
    requestAnimationFrame(() =>
      document.getElementById("draft-line-" + result.index)?.focus(),
    );
  }
  const [focus, frame] = useState(50),
    [punch, zoom] = useState(false),
    [mp4, format] = useState(false);
  const [start, trim] = useState(0),
    [percent, reportProgress] = useState<number | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const [stories, vertical] = useState(!!item.data.story);
  const [dragMode, mode] = useState<"swipe" | "text" | "photo">("swipe");
  const drag = useRef<{
    x: number;
    y: number;
    i: number;
    pointer: number;
  } | null>(null);
  const [marker, mark] = useState<{ x: number; y: number } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [coverPhoto, setCoverPhoto] = useState<HTMLImageElement>();
  const reel = d.kind === "reel",
    style = d.style,
    times = beats(d),
    report = editorialDesk(d, rules, previous),
    version = history[0].version,
    dirty = draftSignature(d) !== draftSignature(history[0].data);
  const [protectedText, protect] = useState<string[]>([]);
  const copy = [...d.lines, d.caption];
  const keep = copy.flatMap((text, index) =>
    protectedText.includes(text) ? [index] : [],
  );
  const merge = latest && reconcileDraft(history[0].data, d, latest.data);
  function combine(takeSaved: boolean) {
    if (!latest || !merge) return;
    const next = takeSaved
      ? reconcileDraft(history[0].data, d, latest.data, true).draft
      : merge.draft;
    record(withCurrent(latest, history));
    update(startEdits(next));
    remember(undefined);
    schedule(latest.scheduledFor);
    go(0);
    conflict(undefined);
    say("");
  }
  const review = editorialChecks(d);
  const blocked = violations(d, rules);
  const issue = editable.safeParse(d).success
    ? check(d)
    : "Fill in every slide or beat and the caption.";
  useEffect(() => {
    let alive = true;
    if (!reel) {
      fail(false);
      picture(d)
        .then((img) => {
          if (alive) {
            setCoverPhoto(img);
            if (canvas.current) draw(canvas.current, d, i, img, stories);
          }
        })
        .catch((failure: unknown) => {
          reportFailure("editor.preview", failure);
          if (alive) {
            setCoverPhoto(undefined);
            fail(true);
          }
        });
    }
    return () => {
      alive = false;
    };
  }, [i, d, reel, stories]);
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip);
    },
    [clip],
  );
  // For a scripted reel RoughCut guards both script and footage in one dialog.
  useEditExit(() => !reel && dirty);
  const change = (index: number, value: string) => {
    go(index);
    set(
      { ...d, lines: d.lines.map((v, j) => (j === index ? value : v)) },
      "line" + index,
    );
  };
  const restyle = (v: Partial<typeof style>) =>
    set(
      { ...d, style: { ...style, ...v } },
      v.size !== undefined
        ? "size"
        : v.palette
          ? "palette" +
            v.palette.findIndex(
              (color, index) => color !== style.palette[index],
            )
          : "",
    );
  const layout = style.layouts?.[i] ?? slideDefaults;
  function place(patch: Partial<typeof layout> | null, group = "") {
    const layouts = d.lines.map((_, j) =>
      j === i
        ? patch
          ? { ...layout, ...patch }
          : null
        : (style.layouts?.[j] ?? null),
    );
    set(
      {
        ...d,
        style: {
          ...style,
          layouts: layouts.some(Boolean) ? layouts : undefined,
        },
      },
      group ? group + i : "",
    );
  }
  const [undo, remember] = useState<{
    before: typeof d;
    applied: Pick<typeof d, "lines" | "caption">;
  }>();

  useEffect(() => {
    const read = () =>
      vertical(!!item.data.story || window.location.hash === "#stories");
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [item.data.story]);
  const automaticSave = !scheduled && item.review === "draft";
  const ready =
    automaticSave && dirty && !issue && !latest && !busy && !error && !cutBusy;
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => void run(true, true), 4500);
    return () => clearTimeout(timer);
  });
  async function run(save: boolean, automatic = false, story = false) {
    wait(true);
    say("");
    try {
      if (save) {
        const r = await saveDraft(
          id,
          item.id,
          version,
          d,
          scheduled,
          automatic,
        );
        if (r.latest) {
          conflict(r.latest);
        } else if (r.error) say(r.error);
        else if (r.version && r.data) {
          const saved = r.data;
          record(withCurrent({ version: r.version, data: saved }, history));
          // Keep any edits typed while the request was in flight.
          update((s) => savedEdit(s, d, saved));
          schedule(null);
        }
      } else if (reel) download(new Blob([subtitles(d)]), "captions.srt");
      else {
        setExportStatus("Preparing images…");
        await exportSlides(d, undefined, story, (frame, total) =>
          setExportStatus("Exporting image " + frame + " of " + total),
        );
      }
    } catch (failure) {
      say(
        withReference(
          "Could not confirm the change. Keep a copy of your edits and check the saved version before retrying.",
          reportFailure("editor.save", failure),
        ),
      );
    } finally {
      setExportStatus("");
      wait(false);
    }
  }
  const locked = busy || cutBusy || !!latest;
  function travel(direction: "undo" | "redo") {
    if (locked) return;
    const next = step(timeline, direction);
    if (next === timeline) return;
    const changed = next.data.lines.findIndex((line, j) => line !== d.lines[j]);
    go(changed < 0 ? Math.min(i, next.data.lines.length - 1) : changed);
    update(next);
  }
  return (
    <>
      <Link className="eyebrow blue" href={paths[d.kind]}>
        ← {reel ? "Reel Studio" : "Carousels"}
      </Link>
      <h1>{reel ? "Edit your reel" : "Edit your carousel"}</h1>
      <HookPicker
        draft={d}
        locked={locked}
        apply={(next) => {
          set(next);
          go(0);
        }}
      />
      <Rate area={reel ? "Reel script" : "Carousel"} />
      <EditorialReview
        previous={previous}
        draft={d}
        rules={rules}
        apply={set}
        locked={locked}
        dirty={dirty}
        keep={keep}
        onKeep={(indexes) => protect([...new Set(indexes.map((i) => copy[i]))])}
        teachAt={
          manager && d.brandId === account
            ? { workspace: id, account, piece: item.id, version }
            : undefined
        }
        focus={(n) => {
          if (n < d.lines.length) go(n);
          document
            .getElementById(
              n === d.lines.length ? "draft-caption" : "draft-line-" + n,
            )
            ?.focus();
        }}
      />
      <ForecastPanel
        draft={d}
        account={account}
        workspace={id}
        piece={item.id}
        locked={locked}
        apply={(title) => change(0, title)}
      />
      <div className="row">
        <span role="status">
          {d.source}
          {d.dnaRevision ? " · Creative DNA v" + d.dnaRevision : ""} ·{" "}
          {exportStatus ||
            (dirty
              ? busy
                ? "Saving…"
                : ready
                  ? "Autosave pending"
                  : "Unsaved changes"
              : "Saved · v" + version)}
        </span>
        <div className="actions-inline">
          {!dirty && (
            <Link className="button secondary" href={"/content/" + item.id}>
              Review & history
            </Link>
          )}
          <button
            disabled={busy || !!issue || !dirty || !!latest}
            onClick={() => run(true)}
          >
            Save changes
          </button>
          <button
            className="secondary"
            disabled={busy || !!issue || !!blocked.length || broken}
            onClick={() => run(false, false, stories)}
          >
            <Download size={16} />
            {reel ? "Export SRT" : stories ? "Export stories" : "Export PNGs"}
          </button>
          {reel && !dirty && (
            <Link
              href={"/teleprompter/" + item.id}
              className="button secondary"
            >
              Teleprompter
            </Link>
          )}
          {reel && (
            <button
              className="secondary"
              disabled={!!issue || !!blocked.length}
              onClick={() =>
                download(
                  new Blob([d.lines.join("\n\n") + "\n\n" + d.caption]),
                  "script.txt",
                )
              }
            >
              Script TXT
            </button>
          )}
        </div>
      </div>
      <div className="actions-inline my-4" id="export-options">
        <WritingAssistant
          protectedLines={keep}
          advice={report.weakest.advice}
          userId={userId}
          member={!manager}
          workspace={id}
          id={item.id}
          draft={d}
          version={version}
          ai={ai}
          account={account}
          locked={dirty || !!latest || busy || d.brandId !== account}
          apply={(copy) => {
            remember({ before: d, applied: copy });
            set({ ...d, ...copy });
            go(0);
          }}
        />
        {undo &&
          undo.applied.caption === d.caption &&
          undo.applied.lines.join("\n") === d.lines.join("\n") && (
            <button
              className="secondary small"
              onClick={() => {
                set({
                  ...d,
                  lines: undo.before.lines,
                  caption: undo.before.caption,
                });
                remember(undefined);
                go(0);
              }}
            >
              Undo rewrite
            </button>
          )}
        {!reel && (
          <button
            className="secondary small"
            aria-pressed={stories}
            onClick={() => vertical(!stories)}
          >
            {stories
              ? "9:16 stories · Switch to 4:5"
              : "Export as stories · 9:16"}
          </button>
        )}
        {!dirty && (
          <>
            <CreateButton
              className="secondary small"
              seed={{
                id: item.id,
                title: d.lines[0],
                platform: d.platform,
                intent: d.intent,
                offerId: d.offerId,
                avatarId: d.avatarId,
                format: reel ? "Carousel" : "Reel",
              }}
            >
              Repurpose
            </CreateButton>
            <Link
              className="blue"
              href={
                "/planner?piece=" +
                item.id +
                (d.director ? "&date=" + d.director.date : "")
              }
            >
              Plan post →
            </Link>
            {manager && (
              <Link
                className="blue"
                href={"/audience/campaigns?from=" + item.id}
              >
                Adapt for email →
              </Link>
            )}
          </>
        )}
        {d.reference && (
          <a
            className="blue"
            target="_blank"
            rel="noreferrer"
            href={d.reference}
          >
            Reference →
          </a>
        )}
      </div>
      {!reel && (
        <>
          <TemplatePicker
            photo={coverPhoto}
            deck={d}
            index={i}
            change={restyle}
            disabled={locked}
          />
          <DeckDirection
            draft={d}
            keep={keep}
            story={stories}
            disabled={locked}
            apply={set}
            go={go}
          />
          <ArtDirection
            draft={d}
            story={stories}
            disabled={busy || !!latest}
            apply={(v) =>
              set(
                {
                  ...d,
                  style: {
                    ...v,
                    template: style.template,
                    byline: style.byline,
                    layouts: style.layouts,
                  },
                },
                "",
              )
            }
          />
        </>
      )}
      {(customers.length > 0 || d.avatarId) && (
        <section className="panel my-4">
          <CustomerPicker
            fixed
            people={customers}
            value={d.avatarId}
            disabled={busy}
            onChange={(avatarId) =>
              set({
                ...d,
                avatarId: avatarId ?? null,
                reader: customers.find((p) => p.id === avatarId)?.name ?? "",
              })
            }
          />
          <p className="hint">
            Changing the reader keeps your text. Save before repurposing or
            rewriting for this customer.
          </p>
        </section>
      )}
      {scheduled && (
        <p>
          Saving changes will remove the planned date. Schedule the new version
          again.
        </p>
      )}
      {latest && merge && (
        <section className="panel fields" aria-label="Review newer draft">
          <h2>
            {latest.version === version
              ? "The schedule changed"
              : "Another edit was saved"}
          </h2>
          <div role="status">
            {latest.version !== version && (
              <>Version {latest.version} is available. </>
            )}
            Your changes are still here. Review them before saving.
            {latest.scheduledFor && (
              <>
                {" "}
                Saving a revision will remove the slot for{" "}
                {latest.scheduledFor
                  .toISOString()
                  .slice(0, 16)
                  .replace("T", " ")}{" "}
                UTC.
              </>
            )}
            {scheduled &&
              !latest.scheduledFor &&
              " This post is no longer scheduled."}
          </div>
          {merge.conflicts.map((field) => (
            <div key={field.label} className="inset">
              <strong>{field.label}</strong>
              <p>Yours · {field.mine}</p>
              <p>Saved · {field.saved}</p>
            </div>
          ))}
          {merge.conflicts.length > 0 && (
            <div>
              Choose which version to keep for the differences above. Changes to
              other fields will be combined.
            </div>
          )}
          <div className="actions-inline">
            <button disabled={busy || cutBusy} onClick={() => combine(false)}>
              {merge.conflicts.length
                ? "Keep my version of these fields"
                : latest.version === version
                  ? "Review changes"
                  : "Combine edits"}
            </button>
            {merge.conflicts.length > 0 && (
              <button
                disabled={busy || cutBusy}
                className="secondary"
                onClick={() => combine(true)}
              >
                Use saved version of these fields
              </button>
            )}
          </div>
        </section>
      )}
      {!!blocked.length && (
        <div role="alert" className="panel fields">
          <strong>Resolve before export or approval</strong>
          {blocked.map(({ line, field, advice }, i) => (
            <div className="actions-inline" key={i}>
              <button
                className="secondary small"
                type="button"
                onClick={() =>
                  document
                    .getElementById(
                      line === d.lines.length
                        ? "draft-caption"
                        : "draft-line-" + line,
                    )
                    ?.focus()
                }
              >
                {field}
              </button>
              {advice}
            </div>
          ))}
          {manager && account === item.data.brandId && (
            <Link href="/director#quality">Review writing rules →</Link>
          )}
        </div>
      )}
      {(issue || error) && <p role="alert">{issue || error}</p>}
      <div className="columns">
        <section className="panel fields">
          <div className="row">
            <span className="eyebrow">Sequence</span>
            <IntentChip intent={d.intent} />
          </div>
          <div className="actions-inline">
            <button
              className="secondary small"
              disabled={locked || !timeline.past.length}
              onClick={() => travel("undo")}
            >
              <Undo2 size={16} />
              Undo
            </button>
            <button
              className="secondary small"
              disabled={locked || !timeline.future.length}
              onClick={() => travel("redo")}
            >
              <Redo2 size={16} />
              Redo
            </button>
            {!reel && (
              <span aria-live="polite">{d.lines.length} slides · 6–10</span>
            )}
          </div>
          {reel && (
            <label>
              Length in seconds
              <select
                value={d.duration}
                onChange={(e) =>
                  set({ ...d, duration: Number(e.target.value), cuts: null })
                }
              >
                {Array.from({ length: 46 }, (_, index) => 15 + index).map(
                  (v) => (
                    <option key={v}>{v}</option>
                  ),
                )}
              </select>
            </label>
          )}
          {reel ? (
            <Delivery draft={d} locked={locked} apply={set} />
          ) : (
            <SlideReview draft={d} locked={locked} apply={set} select={go} />
          )}
          {review.length > 0 && (
            <details className="inset">
              <summary>
                Editorial review · {review.length}{" "}
                {review.length === 1 ? "suggestion" : "suggestions"}
              </summary>
              <div className="fields">
                {review.map(({ area, advice, line }) => (
                  <div key={area + line}>
                    <strong>{area}</strong>
                    <p>{advice}</p>
                    <button
                      type="button"
                      className="secondary small"
                      onClick={() =>
                        document
                          .getElementById(
                            line === d.lines.length
                              ? "draft-caption"
                              : "draft-line-" + line,
                          )
                          ?.focus()
                      }
                    >
                      {line === d.lines.length
                        ? "Review caption"
                        : "Review " + (reel ? "beat " : "slide ") + (line + 1)}
                    </button>
                  </div>
                ))}
              </div>
            </details>
          )}
          <Replace draft={d} locked={locked} apply={set} />
          {d.lines.map((v, j) => {
            const number = j + 1;
            const controls = [
              ["up", ArrowUp, "Move slide " + number + " up", j === 0],
              [
                "down",
                ArrowDown,
                "Move slide " + number + " down",
                number === d.lines.length,
              ],
              [
                "insert",
                Plus,
                "Add after slide " + number,
                d.lines.length >= 10,
              ],
              [
                "duplicate",
                Copy,
                "Duplicate slide " + number,
                d.lines.length >= 10,
              ],
              ["remove", Trash2, "Remove slide " + number, d.lines.length <= 6],
            ] as const;
            return (
              <div key={j} className={sequence.slide}>
                <div className={sequence.tools}>
                  <label
                    htmlFor={"draft-line-" + j}
                    className={j === i ? "blue" : ""}
                  >
                    {reel
                      ? times[j].name +
                        " · " +
                        times[j].start +
                        "–" +
                        times[j].end +
                        "s"
                      : "Slide " + number}
                  </label>
                  {!reel &&
                    controls.map(([action, Icon, label, disabled]) => (
                      <button
                        key={action}
                        type="button"
                        className={sequence.control}
                        title={label}
                        aria-label={label}
                        disabled={locked || disabled}
                        onClick={() => moveSlide(j, action)}
                      >
                        <Icon size={16} />
                      </button>
                    ))}
                </div>
                <textarea
                  id={"draft-line-" + j}
                  value={v}
                  rows={2}
                  maxLength={240}
                  onFocus={() => go(j)}
                  onChange={(e) => change(j, e.target.value)}
                />
              </div>
            );
          })}
          <label>
            Caption
            <textarea
              rows={6}
              maxLength={1600}
              id="draft-caption"
              value={d.caption}
              onChange={(e) =>
                set({ ...d, caption: e.target.value }, "caption")
              }
            />
          </label>
          <Rate area="Caption" />
          <details>
            <summary>Repurpose for six channels</summary>
            <p className="hint">
              Text layouts from your current edits. Review before posting.
              Download to keep a copy.
            </p>
            <div className="fields">
              {packageText(d.lines, d.caption).map(({ name, text }) => (
                <label key={name}>
                  {name}
                  <textarea
                    readOnly
                    value={text}
                    rows={3}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
              ))}
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  download(
                    new Blob(
                      [
                        packageText(d.lines, d.caption)
                          .map((p) => p.name + "\n" + p.text)
                          .join("\n\n"),
                      ],
                      { type: "text/plain;charset=utf-8" },
                    ),
                    "channel-drafts.txt",
                  )
                }
              >
                Download all text drafts
              </button>
            </div>
          </details>
          <details>
            <summary>Previous versions</summary>
            {history.map((h) => (
              <div key={h.version} className="inset">
                <p>
                  v{h.version} · {h.data.lines[0]}
                </p>
                <CompareVersion
                  draft={d}
                  saved={h.data}
                  apply={set}
                  locked={locked}
                />
                <button
                  className="secondary small"
                  disabled={busy || cutBusy || !!latest}
                  onClick={() => {
                    if (
                      dirty &&
                      !window.confirm(
                        "Replace your unsaved draft with this version?",
                      )
                    )
                      return;
                    go(0);
                    set(h.data);
                  }}
                >
                  Load v{h.version} into editor
                </button>
              </div>
            ))}
          </details>
        </section>
        <section className="preview-pane">
          {reel ? (
            <div className="panel fields">
              <div className="actions-inline">
                <button
                  disabled={busy || cutBusy}
                  className={auto ? "" : "secondary"}
                  aria-pressed={auto}
                  onClick={() => automatic(true)}
                >
                  Auto cut
                </button>
                <button
                  disabled={busy || cutBusy}
                  className={auto ? "secondary" : ""}
                  aria-pressed={!auto}
                  onClick={() => automatic(false)}
                >
                  Single take
                </button>
              </div>
              <details>
                <summary>Caption timing</summary>
                <p className="hint">
                  Adjust when each beat begins. Save changes to use these times
                  in your teleprompter and captions.
                </p>
                {times.slice(1).map((beat, j) => (
                  <label key={beat.name}>
                    {beat.name} · {beat.start}s
                    <input
                      type="range"
                      min={times[j].start + 1}
                      max={beat.end - 1}
                      value={beat.start}
                      onChange={(e) => {
                        const cuts = times.slice(1).map((b) => b.start);
                        cuts[j] = Number(e.target.value);
                        set({ ...d, cuts }, "timing" + j);
                      }}
                    />
                  </label>
                ))}
                <button
                  className="secondary"
                  onClick={() => set({ ...d, cuts: null })}
                >
                  Reset timing
                </button>
              </details>
              <div hidden={!auto}>
                <RoughCut
                  draftDirty={dirty}
                  account={d.brandId}
                  userId={userId}
                  reelId={item.id}
                  restoreDraft={set}
                  workspace={id}
                  cloudScenes={cloudScenes}
                  transcription={transcription}
                  onBusy={setCutBusy}
                  draft={d}
                  disabled={busy || !!issue || !!blocked.length}
                />
              </div>
              {!auto && (
                <>
                  <label>
                    Preview with your footage · stays on this device
                    <input
                      type="file"
                      accept="video/*"
                      disabled={busy}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        load(f ? URL.createObjectURL(f) : "");
                      }}
                    />
                  </label>
                  <div className="footage">
                    {clip && (
                      <video
                        controls
                        playsInline
                        style={{ objectPosition: focus + "% center" }}
                        src={clip}
                        onTimeUpdate={(e) => {
                          const t = e.currentTarget.currentTime - start;
                          const index = times.findIndex((a) => a.end > t);
                          go(index < 0 ? 4 : index);
                        }}
                      />
                    )}
                    <span
                      style={{
                        background: style.palette[1] + "e6",
                        color: style.palette[0],
                        fontSize: Math.round(style.size / 4),
                        fontFamily:
                          style.fonts === "Sans"
                            ? "inherit"
                            : style.fonts === "Serif"
                              ? "serif"
                              : "monospace",
                        ...previewStyle(
                          style.fonts,
                          beatRole(i, d.lines.length),
                        ),
                        textAlign: style.alignment,
                      }}
                    >
                      {d.lines[i]}
                    </span>
                  </div>
                  <p className="hint">
                    Video export crops to 1080 × 1920 and burns in captions.
                    Keep this tab visible while recording. SRT contains plain
                    text and timing.
                  </p>
                  {clip && (
                    <>
                      <label>
                        Start at second
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={start}
                          disabled={busy}
                          onChange={(e) => trim(Number(e.target.value))}
                        />
                      </label>
                      <label>
                        Horizontal focus · {focus}%
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={focus}
                          onChange={(e) => frame(+e.target.value)}
                        />
                      </label>
                      <label className="check consent-label">
                        <input
                          type="checkbox"
                          checked={punch}
                          onChange={(e) => zoom(e.target.checked)}
                        />{" "}
                        Punch in on beats 2 and 4 during export
                      </label>
                      {typeof MediaRecorder !== "undefined" &&
                        MediaRecorder.isTypeSupported(
                          "video/mp4;codecs=avc1.42E028,mp4a.40.2",
                        ) && (
                          <label className="check">
                            <input
                              type="checkbox"
                              checked={mp4}
                              onChange={(e) => format(e.target.checked)}
                            />{" "}
                            Export MP4
                          </label>
                        )}
                      <p className="hint">
                        Exports up to {d.duration} seconds from this point.
                        Changes made during export apply to the next recording.
                      </p>
                      {percent === null ? (
                        <button
                          disabled={busy || !!issue || !!blocked.length}
                          onClick={async () => {
                            wait(true);
                            say("");
                            reportProgress(0);
                            const abort = new AbortController();
                            controller.current = abort;
                            try {
                              const { encode } = await import("@/lib/reel");
                              await encode(
                                clip,
                                d,
                                start,
                                reportProgress,
                                abort.signal,
                                focus,
                                punch,
                                mp4,
                              );
                            } catch (failure) {
                              if (!abort.signal.aborted)
                                reportFailure("editor.export", failure);
                              if (!abort.signal.aborted)
                                say(
                                  "Video export failed. Check the start time, keep this tab visible and use a browser with WebM recording.",
                                );
                            } finally {
                              wait(false);
                              reportProgress(null);
                            }
                          }}
                        >
                          Export video
                        </button>
                      ) : (
                        <button
                          className="secondary"
                          onClick={() => controller.current?.abort()}
                        >
                          Cancel export · {percent}%
                        </button>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          ) : (
            <>
              {broken ? (
                <p role="alert">Choose a replacement photo or a solid color.</p>
              ) : null}
              <div
                className="actions-inline"
                role="group"
                aria-label="Slide interaction"
              >
                {(
                  [
                    "swipe",
                    "text",
                    ...(style.photo ? ["photo" as const] : []),
                  ] as const
                ).map((v) => (
                  <button
                    type="button"
                    key={v}
                    disabled={locked}
                    aria-pressed={dragMode === v}
                    className={dragMode === v ? "small" : "small secondary"}
                    onClick={() => mode(v)}
                  >
                    {v === "swipe"
                      ? "Swipe preview"
                      : v === "text"
                        ? "Place text"
                        : "Frame photo"}
                  </button>
                ))}
              </div>
              <p className="hint">
                {dragMode === "swipe"
                  ? "Swipe across the preview or choose a slide below."
                  : dragMode === "text"
                    ? "Drag or tap to snap text to the left or centre at three heights."
                    : "Drag the photo within the frame. Only cropped edges can move."}
              </p>
              <div
                style={{
                  position: "relative",
                  maxWidth: 410,
                  margin: "auto",
                  width: "100%",
                }}
              >
                <canvas
                  style={{
                    touchAction: dragMode === "swipe" ? "pan-y" : "none",
                    cursor: dragMode === "swipe" ? "grab" : "crosshair",
                    display: broken ? "none" : "block",
                  }}
                  onPointerDown={(e) => {
                    if (!e.isPrimary || e.button !== 0 || locked) return;
                    drag.current = {
                      x: e.clientX,
                      y: e.clientY,
                      i,
                      pointer: e.pointerId,
                    };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (
                      drag.current?.pointer !== e.pointerId ||
                      dragMode === "swipe"
                    )
                      return;
                    const box = e.currentTarget.getBoundingClientRect();
                    mark({
                      x: Math.max(
                        0,
                        Math.min(1, (e.clientX - box.left) / box.width),
                      ),
                      y: Math.max(
                        0,
                        Math.min(1, (e.clientY - box.top) / box.height),
                      ),
                    });
                  }}
                  onLostPointerCapture={(e) => {
                    if (drag.current?.pointer === e.pointerId) {
                      drag.current = null;
                      mark(null);
                    }
                  }}
                  onPointerUp={(e) => {
                    const start = drag.current;
                    if (!start || start.pointer !== e.pointerId) return;
                    drag.current = null;
                    mark(null);
                    if (start.i !== i || locked) return;
                    const box = e.currentTarget.getBoundingClientRect();
                    const dx = e.clientX - start.x,
                      dy = e.clientY - start.y;
                    if (dragMode === "swipe") {
                      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy))
                        go(
                          Math.min(
                            d.lines.length - 1,
                            Math.max(0, i + (dx < 0 ? 1 : -1)),
                          ),
                        );
                    } else if (dragMode === "photo" && style.photo) {
                      const bound = (v: number) =>
                        Math.round(Math.max(0, Math.min(100, v)));
                      place({
                        focusX: bound(
                          (layout.focusX ?? 50) - (dx * 100) / box.width,
                        ),
                        focusY: bound(
                          (layout.focusY ?? 50) - (dy * 100) / box.height,
                        ),
                      });
                    } else if (dragMode === "text") {
                      const y = (e.clientY - box.top) / box.height;
                      place({
                        alignment:
                          (e.clientX - box.left) / box.width < 0.35
                            ? "left"
                            : "center",
                        position:
                          y < 1 / 3 ? "top" : y > 2 / 3 ? "bottom" : "middle",
                      });
                    }
                  }}
                  hidden={broken}
                  ref={canvas}
                  aria-label={d.lines[i]}
                  className="artboard"
                />
                {marker && (
                  <div
                    aria-hidden="true"
                    style={{
                      pointerEvents: "none",
                      position: "absolute",
                      inset: 0,
                      overflow: "hidden",
                    }}
                  >
                    <span
                      style={{
                        position: "absolute",
                        top: 0,
                        bottom: 0,
                        left:
                          (dragMode === "text"
                            ? marker.x < 0.35
                              ? 8
                              : 50
                            : marker.x * 100) + "%",
                        borderLeft: "2px dashed #416bff",
                      }}
                    />
                    <span
                      style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        top:
                          (dragMode === "text"
                            ? marker.y < 1 / 3
                              ? 20
                              : marker.y > 2 / 3
                                ? 80
                                : 50
                            : marker.y * 100) + "%",
                        borderTop: "2px dashed #416bff",
                      }}
                    />
                  </div>
                )}
              </div>
            </>
          )}
          <div className="tabs">
            {d.lines.map((_, j) => (
              <button
                key={j}
                aria-label={"Preview " + (j + 1)}
                className={j === i ? "" : "secondary"}
                onClick={() => go(j)}
              >
                {j + 1}
              </button>
            ))}
          </div>
          {!reel && (
            <details className="panel">
              <summary>
                Slide {i + 1} layout{style.layouts?.[i] ? " · Custom" : ""}
              </summary>
              <fieldset className="fields" disabled={locked}>
                <div className="pair">
                  <label>
                    Text position
                    <select
                      value={layout.position}
                      onChange={(e) =>
                        place({
                          position: e.target.value as typeof layout.position,
                        })
                      }
                    >
                      <option value="top">Top</option>
                      <option value="middle">Middle</option>
                      <option value="bottom">Bottom</option>
                    </select>
                  </label>
                  <label>
                    Slide alignment
                    <select
                      value={layout.alignment}
                      onChange={(e) =>
                        place({
                          alignment: e.target.value as typeof layout.alignment,
                        })
                      }
                    >
                      <option value="inherit">Use deck setting</option>
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                    </select>
                  </label>
                </div>
                <label>
                  Text scale · {layout.scale}%
                  <input
                    type="range"
                    min={70}
                    max={130}
                    value={layout.scale}
                    onChange={(e) =>
                      place({ scale: Number(e.target.value) }, "scale")
                    }
                  />
                </label>
                {style.photo &&
                  (["focusX", "focusY"] as const).map((axis) => (
                    <label key={axis}>
                      Crop {axis === "focusX" ? "horizontal" : "vertical"} ·{" "}
                      {layout[axis] ?? 50}%
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={layout[axis] ?? 50}
                        onChange={(e) =>
                          place({ [axis]: Number(e.target.value) }, axis)
                        }
                      />
                    </label>
                  ))}
                {style.photo && (
                  <label>
                    Photo shading · {layout.shade}%
                    <input
                      type="range"
                      min={50}
                      max={90}
                      value={layout.shade}
                      onChange={(e) =>
                        place({ shade: Number(e.target.value) }, "shade")
                      }
                    />
                  </label>
                )}
                <small>
                  Long copy shrinks to fit. Applies to this slide in the preview
                  and exported images.
                </small>
                <button
                  type="button"
                  className="secondary small"
                  disabled={!style.layouts?.[i]}
                  onClick={() => place(null)}
                >
                  Reset slide layout
                </button>
              </fieldset>
            </details>
          )}
          {
            <div className="panel fields">
              <div className="pair">
                <label>
                  Typeface
                  <select
                    value={style.fonts}
                    onChange={(e) =>
                      restyle({ fonts: e.target.value as typeof style.fonts })
                    }
                  >
                    {(reel ? typefaces : ["Sans", "Serif", "Mono"]).map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Alignment
                  <select
                    value={style.alignment}
                    onChange={(e) =>
                      restyle({
                        alignment: e.target.value as "center" | "left",
                      })
                    }
                  >
                    <option>left</option>
                    <option>center</option>
                  </select>
                </label>
              </div>
              <label>
                Type size · {style.size}
                <input
                  type="range"
                  min="48"
                  max="114"
                  value={style.size}
                  onChange={(e) => restyle({ size: Number(e.target.value) })}
                />
              </label>
              <div className="grid grid-cols-3 gap-3">
                {style.palette.map((v, j) => (
                  <label key={j}>
                    {["Paper", "Ink", "Accent"][j]}
                    <input
                      type="color"
                      value={v}
                      onChange={(e) =>
                        restyle({
                          palette: style.palette.map((s, k) =>
                            k === j ? e.target.value : s,
                          ),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              {!reel && (
                <>
                  <label>
                    Background
                    <select
                      value={style.photo ?? ""}
                      onChange={(e) =>
                        restyle({ photo: e.target.value || undefined })
                      }
                    >
                      <option value="">Solid color</option>
                      {style.photo &&
                        !images.some((x) => x.id === style.photo) && (
                          <option value={style.photo}>Missing photo</option>
                        )}
                      {images.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="actions-inline">
                    <Link
                      href="/library"
                      className="blue"
                      target="_blank"
                      rel="noopener"
                    >
                      Open Image Library ↗
                    </Link>
                    <button
                      type="button"
                      className="secondary small"
                      disabled={busy || refreshing}
                      onClick={() =>
                        refresh(async () => {
                          try {
                            const updated = await listPhotos(id);
                            setImages(updated);
                            say("");
                          } catch (failure) {
                            reportFailure("editor.photos", failure);
                            say(
                              "Photos could not refresh. Check the workspace and try again.",
                            );
                          }
                        })
                      }
                    >
                      {refreshing ? "Refreshing…" : "Refresh photos"}
                    </button>
                  </div>
                </>
              )}
            </div>
          }
        </section>
      </div>
    </>
  );
}
