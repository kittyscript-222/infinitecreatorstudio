"use client";
import { palettes } from "@/lib/reel-art";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Check } from "lucide-react";
import { previewStyle, selection, trios, typefaces } from "@/lib/typefaces";
import type { Draft } from "@/lib/ai/model";
import css from "./font-presets.module.css";

type Name = Draft["style"]["fonts"];
export type FontControls = {
  art: import("@/lib/reel-art").Art;
  value: Name;
  apply: (name: Name) => void;
  disabled: boolean;
  sample: string;
  edit: (text: string) => void;
};
export const options: Name[] = [
  "Barlow 700",
  ...typefaces.filter(
    (name) => name !== "Barlow 700" && selection(name).length > 0,
  ),
];
export const basics: Name[] = ["Sans", "Serif", "Mono"];
export function style(name: Name, role: 0 | 1 | 2) {
  return (
    previewStyle(name, role) ?? {
      fontFamily:
        name === "Serif"
          ? "Georgia, serif"
          : name === "Mono"
            ? "monospace"
            : "inherit",
    }
  );
}

export function TypeSample({
  value,
  sample,
  art,
}: Pick<FontControls, "value" | "sample" | "art">) {
  return (
    <div
      style={{ color: palettes[art.color][0] }}
      className={css.sample}
      aria-label="Font preview"
      role="group"
    >
      <span style={{ ...style(value, 2), color: palettes[art.color][2] }}>
        CREATOR NOTES
      </span>
      <strong style={style(value, 0)}>{sample.trim() || "off script"}</strong>
      <i style={style(value, 1)}>behind the scenes</i>
    </div>
  );
}

export function FontPresets({
  value,
  apply,
  disabled,
  sample,
  edit,
  captioned = false,
}: FontControls & { captioned?: boolean }) {
  const [browse, page] = useState<number>();
  const start =
    browse ?? Math.max(0, Math.floor(options.indexOf(value) / 3) * 3);
  const total = Math.ceil(options.length / 3);
  return (
    <section className={css.panel} aria-label="Font presets">
      <div className={css.row}>
        <strong>Caption font</strong>
        <div className={css.nav}>
          <button
            type="button"
            aria-label="Previous font presets"
            onClick={() => page(start === 0 ? (total - 1) * 3 : start - 3)}
          >
            <ChevronLeft size={16} />
          </button>
          <small>
            {start / 3 + 1} / {total}
          </small>
          <button
            type="button"
            aria-label="Next font presets"
            onClick={() => page(start + 3 >= options.length ? 0 : start + 3)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className={css.grid}>
        {options.slice(start, start + 3).map((name) => (
          <button
            type="button"
            key={name}
            disabled={disabled}
            aria-label={"Apply " + name}
            title={name}
            aria-pressed={value === name}
            onClick={() => apply(name)}
          >
            <span style={style(name, 0)}>Aa</span>
            <i style={style(name, 1)}>story</i>
            <small>{name.split(" · ")[0].replace(" 700", "")}</small>
            {name === value && <Check size={13} />}
          </button>
        ))}
      </div>
      <select
        aria-label="Reel caption font preset"
        value={value}
        disabled={disabled}
        onChange={(e) => {
          page(undefined);
          apply(e.target.value as Name);
        }}
      >
        <optgroup label="Editorial trios">
          {Object.keys(trios).map((n) => (
            <option key={n}>{n}</option>
          ))}
        </optgroup>
        <optgroup label="Individual fonts">
          {options
            .filter((n) => selection(n).length === 1)
            .map((n) => (
              <option key={n}>{n}</option>
            ))}
        </optgroup>
        <optgroup label="Defaults">
          {basics.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </optgroup>
      </select>
      {!captioned && (
        <input
          aria-label="Font preview text"
          placeholder="off script"
          maxLength={32}
          value={sample}
          onChange={(e) => edit(e.target.value)}
        />
      )}
      <small>
        {captioned
          ? "Selecting a preset refreshes your captioned preview."
          : "Try a preset on the preview. Only your actual captions appear in exports."}
      </small>
    </section>
  );
}
