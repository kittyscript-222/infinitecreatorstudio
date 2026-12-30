"use client";
import { useEffect, useRef, useState } from "react";
import {
  collections,
  compositions,
  setSlideTemplate,
  type Composition,
} from "@/lib/carousel-templates";
import { loadArtFonts } from "@/lib/carousel-art";
import { draw } from "@/lib/render";
import type { Draft } from "@/lib/ai/model";

type Deck = Pick<Draft, "style" | "lines" | "mode" | "caption">;
type Style = Deck["style"];

export default function TemplatePicker({
  deck,
  index,
  change,
  disabled = false,
}: {
  deck: Deck;
  index: number;
  change: (patch: Partial<Style>) => void;
  disabled?: boolean;
}) {
  const [expanded, expand] = useState(false);
  const refs = useRef<(HTMLCanvasElement | null)[]>([]);
  const { style, lines } = deck;
  const selected = style.template ?? "Classic";
  const override = style.layouts?.[index]?.template;
  useEffect(() => {
    if (!expanded) return;
    let active = true;
    const timer = setTimeout(async () => {
      await loadArtFonts();
      if (!active) return;
      const canvas = document.createElement("canvas");
      collections.forEach((template, k) => {
        const preview = refs.current[k];
        if (!preview) return;
        const ctx = preview.getContext("2d")!;
        const sample = {
          ...deck,
          style: { ...style, template, layouts: undefined },
        };
        if (template === "Studio mix") {
          ctx.clearRect(0, 0, 216, 270);
          const last = lines.length - 1;
          [0, Math.min(1, last), Math.min(2, last), last].forEach(
            (slide, j) => {
              draw(canvas, sample, slide);
              ctx.drawImage(
                canvas,
                (j % 2) * 110,
                Math.floor(j / 2) * 138,
                106,
                132,
              );
            },
          );
        } else {
          draw(canvas, sample, index);
          ctx.drawImage(canvas, 0, 0, 216, 270);
        }
      });
    }, 100);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [expanded, deck, index, style, lines]);
  return (
    <details className="panel" onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>Carousel templates · {selected}</summary>
      {expanded && (
        <fieldset className="fields" disabled={disabled}>
          <small>
            Choose a look for the deck. Studio mix rotates layouts from the
            cover to the closing slide. Individual slide choices take priority.
          </small>
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit,minmax(min(100px,100%),1fr))",
              gap: 8,
            }}
          >
            {collections.map((name, k) => (
              <button
                key={name}
                type="button"
                className={name === selected ? "" : "secondary"}
                aria-pressed={name === selected}
                style={{
                  display: "grid",
                  padding: 6,
                  gap: 6,
                  whiteSpace: "normal",
                  fontSize: 13,
                  height: "auto",
                  minWidth: 0,
                  justifyItems: "center",
                }}
                onClick={() => change({ template: name })}
              >
                <canvas
                  ref={(el) => {
                    refs.current[k] = el;
                  }}
                  width={216}
                  height={270}
                  aria-hidden="true"
                  style={{ width: "100%", maxWidth: 144, borderRadius: 5 }}
                />
                {name}
              </button>
            ))}
          </div>
          <label>
            Slide {index + 1} template
            <select
              value={override ?? ""}
              onChange={(e) =>
                change({
                  layouts: setSlideTemplate(
                    deck,
                    index,
                    (e.target.value || undefined) as Composition | undefined,
                  ),
                })
              }
            >
              <option value="">Follow deck</option>
              {compositions.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          {style.layouts?.some((l) => l?.template) && (
            <button
              type="button"
              className="secondary"
              onClick={() =>
                change({
                  layouts: lines.map((_, i) => {
                    const l = style.layouts?.[i];
                    return l ? { ...l, template: undefined } : null;
                  }),
                })
              }
            >
              Use deck template on every slide
            </button>
          )}
          <small>
            For a custom headline, put it on the first of two lines or the
            middle of three. Thumbnails show the type and colors. Studio mix
            alternates photo and paper slides. Photo strip uses three crops of
            one photo.
          </small>
          <div className="actions-inline">
            {[
              { name: "Sky", palette: ["#f5f8fb", "#192636", "#466d9e"] },
              { name: "Blush", palette: ["#ffeff1", "#341e26", "#a73860"] },
              { name: "Sand", palette: ["#fbf5ea", "#31221b", "#90502d"] },
            ].map(({ name, palette }) => (
              <button
                key={name}
                className="secondary small"
                type="button"
                onClick={() => change({ palette })}
              >
                {name}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </details>
  );
}
