"use client";
import { TabDraft } from "../tab-draft";
import css from "../tools.module.css";
import TemplatePicker from "@/app/carousel-templates";
import { reportFailure } from "@/lib/failures";
import { useState, useRef, useEffect, useCallback } from "react";
import { ArrowLeft, ArrowRight, Download, Plus, Trash2 } from "lucide-react";
import { download, draw, exportSlides, prepareDeck } from "@/lib/render";
import { themes } from "@/lib/themes";
import {
  example,
  openDeck,
  deckFile,
  encodeDeck,
  cropPhoto,
  type Deck,
} from "@/lib/local-deck";
import Rehearse, { useLeaveWarning } from "../rehearse";

export default function Designer() {
  const [deck, setDeck] = useState(example);
  const [scenes, setScenes] = useState<HTMLImageElement>();
  const [photo, setPhoto] = useState<HTMLImageElement>();
  const [i, select] = useState(0);
  const [busy, wait] = useState("");
  const [error, fail] = useState("");
  const [progress, progressTo] = useState(0);
  const [revised, changed] = useState(false);
  const [status, tell] = useState("");
  const [dirty, mark] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const background = useRef<HTMLInputElement>(null);
  const { style, lines } = deck;
  const blank = lines.findIndex((line) => !line.trim());
  const encode = useCallback(
    () => encodeDeck(deck, photo, scenes),
    [deck, photo, scenes],
  );
  useLeaveWarning(dirty);
  useEffect(() => {
    let active = true;
    const frame = requestAnimationFrame(() => {
      void prepareDeck(deck)
        .then(() => {
          if (active && canvas.current)
            draw(canvas.current, deck, i, photo, false, scenes);
        })
        .catch(() => {
          if (active) {
            reportFailure("carousel.export", new Error("Preview unavailable"));
            fail(
              "Could not draw the template. Select a different cover and try again.",
            );
          }
        });
    });
    return () => {
      cancelAnimationFrame(frame);
      active = false;
    };
  }, [deck, i, photo, scenes]);

  function change(patch: Partial<Deck>) {
    setDeck({ ...deck, ...patch });
    mark(true);
    fail("");
    tell("");
  }
  function restyle(patch: Partial<Deck["style"]>) {
    change({ style: { ...style, ...patch } });
  }
  function reorder(ids: number[]) {
    change({
      lines: ids.map((j) => lines[j] ?? ""),
      style: {
        ...style,
        layouts: style.layouts && ids.map((j) => style.layouts?.[j] ?? null),
      },
    });
  }
  function move(to: number) {
    const next = lines.map((_, j) => j);
    next.splice(to, 0, ...next.splice(i, 1));
    reorder(next);
    select(to);
  }
  function canReplace() {
    return (
      !dirty ||
      window.confirm(
        "Discard the current carousel? Cancel to download an editable project first.",
      )
    );
  }
  async function run(
    task: string,
    action: () => Promise<void>,
    message: string,
  ) {
    wait(task);
    fail("");
    tell("");
    try {
      await action();
    } catch (failure) {
      reportFailure("carousel.export", failure);
      fail(message);
    } finally {
      progressTo(0);
      wait("");
    }
  }
  return (
    <fieldset
      className={"deck-maker " + css.tools}
      disabled={!!busy}
      aria-label="Carousel editor"
    >
      <section className="panel fields deck-preview" aria-label="Slide preview">
        <div className="row">
          <span className="eyebrow">Preview · 4:5</span>
          <span className="hint">1080 × 1350</span>
        </div>
        <canvas
          ref={canvas}
          width={1080}
          height={1350}
          role="img"
          aria-label={lines[i] || "Empty slide"}
        />
        <div className="row">
          <button
            className="secondary"
            disabled={!i}
            onClick={() => select(i - 1)}
            aria-label="Previous slide"
          >
            <ArrowLeft size={17} />
          </button>
          <span className="eyebrow" aria-live="polite">
            Slide {i + 1} of {lines.length}
          </span>
          <button
            className="secondary"
            disabled={i === lines.length - 1}
            onClick={() => select(i + 1)}
            aria-label="Next slide"
          >
            <ArrowRight size={17} />
          </button>
        </div>
      </section>
      <section className="panel fields">
        <div className="row">
          <h2>Your slides</h2>
          <div className="actions-inline">
            <button
              className="secondary"
              onClick={() => {
                if (!canReplace()) return;
                setDeck({ ...example, lines: ["", ""], caption: "" });
                fail("");
                tell("");
                changed(true);
                select(0);
                setPhoto(undefined);
                setScenes(undefined);
                mark(false);
              }}
            >
              Start fresh
            </button>
            <button className="secondary" onClick={() => file.current?.click()}>
              Open project
            </button>
            <input
              ref={file}
              type="file"
              hidden
              accept=".json"
              aria-label="Choose carousel project"
              onChange={(e) => {
                const chosen = e.target.files?.[0];
                e.target.value = "";
                if (!chosen || !canReplace()) return;
                void run(
                  "Opening project",
                  async () => {
                    const saved = await openDeck(chosen);
                    changed(true);
                    setDeck(saved.deck);
                    setPhoto(saved.photo);
                    setScenes(saved.scenes);
                    select(0);
                    mark(false);
                    tell("Project opened.");
                  },
                  "Could not open that carousel project. Your slides are unchanged.",
                );
              }}
            />
          </div>
        </div>
        <TabDraft
          name="carousel"
          dirty={dirty || revised}
          encode={encode}
          restore={async (raw) => {
            wait("Restoring draft");
            try {
              const s = await openDeck(new Blob([raw]));
              setDeck(s.deck);
              setScenes(s.scenes);
              setPhoto(s.photo);
              select(0);
              mark(true);
              fail("");
              tell("Draft restored.");
            } finally {
              wait("");
            }
          }}
        />
        <div className="actions-inline deck-numbers">
          {lines.map((line, n) => (
            <button
              key={n}
              className={i === n ? "" : "secondary"}
              aria-pressed={i === n}
              aria-label={
                "Edit slide " + (n + 1) + (line.trim() ? "" : ", empty")
              }
              onClick={() => select(n)}
            >
              {n + 1}
            </button>
          ))}
          <button
            aria-label="Add slide"
            className="secondary"
            disabled={lines.length === 10}
            onClick={() => {
              const next = lines.map((_, j) => j);
              next.splice(i + 1, 0, -1);
              reorder(next);
              select(i + 1);
            }}
          >
            <Plus size={18} />
          </button>
        </div>
        <label>
          Slide {i + 1} text
          <textarea
            value={lines[i]}
            onPaste={(event) => {
              const field = event.currentTarget;
              if (
                lines[i].length -
                  (field.selectionEnd - field.selectionStart) +
                  event.clipboardData
                    .getData("text/plain")
                    .replace(/\r\n?/g, "\n").length >
                240
              ) {
                event.preventDefault();
                fail(
                  "This slide holds 240 characters. Split your text across slides.",
                );
              }
            }}
            rows={3}
            maxLength={240}
            placeholder={
              i ? "Write one thought for this slide" : "Open with a hook"
            }
            onChange={(e) =>
              change({
                lines: lines.map((line, n) =>
                  n === i ? e.target.value : line,
                ),
              })
            }
          />
        </label>
        <div className="actions-inline">
          <button
            className="secondary"
            disabled={!i}
            onClick={() => move(i - 1)}
          >
            Move earlier
          </button>
          <button
            className="secondary"
            disabled={i === lines.length - 1}
            onClick={() => move(i + 1)}
          >
            Move later
          </button>
          <button
            className="secondary"
            aria-label="Remove slide"
            disabled={lines.length <= 2}
            onClick={() => {
              if (
                lines[i].trim() &&
                !window.confirm("Remove slide " + (i + 1) + "?")
              )
                return;
              reorder(lines.map((_, j) => j).filter((n) => n !== i));
              select(Math.min(i, lines.length - 2));
            }}
          >
            <Trash2 size={17} />
          </button>
        </div>
        <TemplatePicker
          scenesImage={scenes}
          photo={photo}
          deck={deck}
          index={i}
          change={restyle}
        />
        <details className={css.group}>
          <summary>Typography, colors & background</summary>
          <div className="fields">
            <div className="pair">
              <label>
                Slide label
                <select
                  value={deck.mode}
                  onChange={(e) =>
                    change({ mode: e.target.value as Deck["mode"] })
                  }
                >
                  {["Story", "Teach", "List"].map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
              <label>
                Typeface
                <select
                  value={style.fonts}
                  onChange={(e) =>
                    restyle({ fonts: e.target.value as typeof style.fonts })
                  }
                >
                  {["Sans", "Serif", "Mono"].map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="pair">
              <label>
                Alignment
                <select
                  value={style.alignment}
                  onChange={(e) =>
                    restyle({
                      alignment: e.target.value as typeof style.alignment,
                    })
                  }
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                </select>
              </label>
              <label>
                Type size · {style.size}
                <input
                  type="range"
                  min={48}
                  max={114}
                  value={style.size}
                  onChange={(e) => restyle({ size: +e.target.value })}
                />
              </label>
            </div>
            {!photo && (
              <>
                <div className="actions-inline">
                  {themes.map((t) => (
                    <button
                      className="secondary"
                      key={t.name}
                      onClick={() =>
                        restyle({
                          palette: t.palette,
                          fonts: t.fonts as typeof style.fonts,
                        })
                      }
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {style.palette.map((color, n) => (
                    <label key={n}>
                      {["Paper", "Ink", "Accent"][n]}
                      <input
                        type="color"
                        value={color}
                        onChange={(e) =>
                          restyle({
                            palette: style.palette.map((c, j) =>
                              n === j ? e.target.value : c,
                            ),
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              </>
            )}
            <div className="actions-inline">
              <button
                className="secondary"
                onClick={() => background.current?.click()}
              >
                {photo ? "Replace photo" : "Add background photo"}
              </button>
              <input
                type="file"
                hidden
                ref={background}
                accept="image/jpeg,image/png,image/webp"
                aria-label="Choose background photo"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  e.target.value = "";
                  if (!chosen) return;
                  void run(
                    "Preparing background",
                    async () => {
                      setPhoto(await cropPhoto(chosen));
                      mark(true);
                      tell("Photo added to every slide.");
                    },
                    "Choose a readable JPEG, PNG or WebP up to 10 MB and 50 megapixels.",
                  );
                }}
              />
              {photo && (
                <button
                  className="secondary"
                  onClick={() => {
                    setPhoto(undefined);
                    change({});
                  }}
                >
                  Remove photo
                </button>
              )}
            </div>
          </div>
        </details>
        <label>
          Post caption
          <textarea
            value={deck.caption}
            rows={2}
            maxLength={1600}
            onChange={(e) => change({ caption: e.target.value })}
          />
        </label>
        <div className="actions-inline">
          <button
            disabled={blank !== -1}
            onClick={() =>
              void run(
                "Preparing PNGs",
                async () => {
                  await exportSlides(
                    deck,
                    photo,
                    false,
                    (current, total) => {
                      wait("Preparing slide " + current + " of " + total);
                      progressTo(current);
                    },
                    scenes,
                  );
                  tell(
                    "Download started. The ZIP includes your slides and caption.",
                  );
                },
                "Could not export the slides. Save the project and try again.",
              )
            }
          >
            <Download size={17} />
            Download ZIP
          </button>
          <button
            className="secondary"
            onClick={() =>
              void run(
                "Saving project",
                async () => {
                  download(deckFile(deck, photo, scenes), "carousel.json");
                  changed(true);
                  mark(false);
                  tell(
                    "Check your downloads for carousel.json before closing this tab.",
                  );
                },
                "Could not save this project. Try a smaller background photo.",
              )
            }
          >
            Save project
          </button>
        </div>
        {blank !== -1 && (
          <div className="hint">
            <button
              className="secondary"
              type="button"
              onClick={() => select(blank)}
            >
              Go to empty slide {blank + 1}
            </button>{" "}
            Add text before exporting.
          </div>
        )}
        {error && <div role="alert">{error}</div>}
        {progress > 0 && (
          <progress
            aria-label="Slide export"
            value={progress}
            max={lines.length}
          />
        )}
        <div role="status">{busy || status}</div>
        <div className="hint">
          Save project downloads an editable file including the cropped photo.
          Keep it private. Download before closing this tab.
        </div>
        <details>
          <summary>Rehearse these slides as a video script</summary>
          <Rehearse text={lines.join("\n")} />
        </details>
      </section>
    </fieldset>
  );
}
