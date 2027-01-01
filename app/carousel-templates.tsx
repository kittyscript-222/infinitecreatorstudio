"use client";
import { useEffect, useRef, useState } from "react";
import {
  covers,
  scenes,
  examples,
  compositionAt,
  setSlideTemplate,
  type Composition,
} from "@/lib/carousel-templates";
import { slideDefaults } from "@/lib/draft-edits";
import { draw } from "@/lib/render";
import { loadArtFonts } from "@/lib/carousel-art";
import type { Draft } from "@/lib/ai/model";
type Deck = Pick<Draft, "style" | "lines" | "mode" | "caption">;
type Style = Deck["style"];

export default function TemplatePicker({
  deck,
  index,
  change,
  disabled = false,
  scenesImage,
  photo,
}: {
  deck: Deck;
  index: number;
  change: (patch: Partial<Style>) => void;
  disabled?: boolean;
  scenesImage?: HTMLImageElement;
  photo?: HTMLImageElement;
}) {
  const [expanded, expand] = useState(false);
  const [single, scope] = useState(false);
  const [failed, fail] = useState(false);
  const refs = useRef<(HTMLCanvasElement | null)[]>([]);
  const { style, lines } = deck;
  const selected = style.template ?? "Classic";
  const slide = style.layouts?.[index];
  const current = compositionAt(deck, index);
  useEffect(() => {
    if (!expanded) return;
    let active = true;
    fail(false);
    void loadArtFonts()
      .then(async () => {
        if (!active) return;
        const canvas = document.createElement("canvas");
        for (const [k, template] of covers.entries()) {
          if (k % 2 === 0)
            await new Promise<void>((resolve) =>
              requestAnimationFrame(() => resolve()),
            );
          if (!active) return;
          const dest = refs.current[k];
          if (!dest) continue;
          draw(
            canvas,
            {
              mode: "Story",
              caption: "",
              style: {
                template,
                fonts: "Sans",
                alignment: "center",
                size: 92,
                palette: ["#ffffff", "#171717", "#ed83ad"],
              },
              lines: [examples[template]],
            },
            0,
            photo,
            false,
            scenesImage,
          );
          dest.getContext("2d")?.drawImage(canvas, 0, 0, 324, 405);
        }
        canvas.width = canvas.height = 0;
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [expanded, scenesImage, photo]);

  function apply(template: Composition | "Studio mix") {
    if (single && template !== "Studio mix") {
      change({ layouts: setSlideTemplate(deck, index, template) });
      return;
    }
    change({
      template,
      layouts: style.layouts?.map((layout) =>
        layout ? { ...layout, template: undefined } : null,
      ),
    });
  }
  return (
    <details className="panel" onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>Carousel templates · {selected}</summary>
      {expanded && (
        <fieldset className="fields" disabled={disabled}>
          <div className="actions-inline">
            {["Whole carousel", "Slide " + (index + 1)].map((v, k) => (
              <button
                type="button"
                key={v}
                onClick={() => scope(!!k)}
                aria-pressed={single === !!k}
                className={single === !!k ? "small" : "secondary small"}
              >
                {v}
              </button>
            ))}
          </div>
          <small>
            Choose a cover to style your own text. Applying a deck layout
            replaces slide template choices and keeps your photo selections.
          </small>
          {failed && (
            <small role="alert">
              Template previews could not load. Close and reopen this section to
              retry.
            </small>
          )}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3,minmax(0,1fr))",
              gap: 6,
            }}
          >
            {covers.map((name, k) => {
              const on = (single ? current : selected) === name;
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  className="secondary"
                  style={{
                    display: "grid",
                    width: "100%",
                    padding: 3,
                    borderRadius: 8,
                    gridTemplateColumns: "minmax(0,1fr)",
                    gap: 5,
                    whiteSpace: "normal",
                    fontSize: 12,
                    lineHeight: 1.25,
                    height: "auto",
                    minWidth: 0,
                    justifyItems: "center",
                    outline: on ? "2px solid currentColor" : undefined,
                  }}
                  onClick={() => apply(name)}
                >
                  <canvas
                    ref={(el) => {
                      refs.current[k] = el;
                    }}
                    width={324}
                    height={405}
                    aria-hidden="true"
                    style={{ width: "100%", height: "auto", borderRadius: 4 }}
                  />
                  {name}
                </button>
              );
            })}
          </div>
          <div className="actions-inline">
            {!single && (
              <button
                type="button"
                className={
                  selected === "Studio mix" ? "small" : "secondary small"
                }
                aria-pressed={selected === "Studio mix"}
                onClick={() => apply("Studio mix")}
              >
                Studio mix
              </button>
            )}
            {single && (
              <button
                type="button"
                className="secondary small"
                onClick={() =>
                  change({ layouts: setSlideTemplate(deck, index) })
                }
              >
                Follow deck
              </button>
            )}
            <button
              type="button"
              className="secondary small"
              onClick={() => apply("Classic")}
            >
              Classic
            </button>
          </div>
          {current !== "Classic" && (
            <>
              {scenesImage && (
                <label>
                  Slide {index + 1} photo
                  <select
                    value={slide?.scene ?? ""}
                    onChange={(e) => {
                      const scene = scenes.find(
                        (value) => value === e.target.value,
                      );
                      change({
                        layouts: lines.map((_, j) =>
                          j === index
                            ? { ...(slide ?? slideDefaults), scene }
                            : (style.layouts?.[j] ?? null),
                        ),
                      });
                    }}
                  >
                    <option value="">Use upload or template photo</option>
                    {scenes.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Profile label on social graphics
                <input
                  maxLength={32}
                  placeholder="Leave blank to hide"
                  value={style.byline ?? "Creator Studio"}
                  onChange={(e) => change({ byline: e.target.value })}
                />
              </label>
              <small>
                For {current}, put the intro, headline and ending on separate
                lines. Studio mix rotates layouts and closes with Sticky note.
                Long text switches to a reading layout.
              </small>
              <div
                style={{
                  whiteSpace: "pre-line",
                  fontSize: 13,
                  borderLeft: "3px solid #ed83ad",
                  paddingLeft: 10,
                }}
              >
                {examples[current]}
              </div>
            </>
          )}
        </fieldset>
      )}
    </details>
  );
}
