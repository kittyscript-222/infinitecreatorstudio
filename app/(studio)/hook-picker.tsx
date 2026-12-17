"use client";
import { Check } from "lucide-react";
import { distinctHooks } from "@/lib/draft-hooks";
import { keepOpening } from "@/lib/creative-transfer";
import type { Draft } from "@/lib/ai/model";
import css from "./hook-picker.module.css";

export default function HookPicker({
  draft,
  locked,
  apply,
}: {
  draft: Draft;
  locked: boolean;
  apply: (next: Draft) => void;
}) {
  const hooks = distinctHooks(draft.variants);
  if (!hooks.length) return null;
  const active = draft.lines[0];
  return (
    <section className={css.picker} aria-label="Choose a hook">
      <div className={css.title}>
        <h2>Choose a hook</h2>
        <span>
          {hooks.includes(active) ? "" : "Custom opening · "}Changes the first{" "}
          {draft.kind === "reel" ? "spoken line" : "slide"} and matching caption
          intro.
        </span>
      </div>
      <div className={css.options}>
        {hooks.map((line, i) => {
          const selected = active === line;
          const next = keepOpening(draft, line);
          const tooLong = next.caption.length > 1600;
          return (
            <button
              key={line}
              type="button"
              aria-pressed={selected}
              className="secondary"
              disabled={locked || tooLong}
              onClick={() => {
                if (!selected) apply(next);
              }}
            >
              <span>
                Hook {i + 1}
                {selected && (
                  <>
                    <Check size={15} aria-hidden /> In use
                  </>
                )}
              </span>
              {line}
              {tooLong && <small>Shorten your caption to fit this hook.</small>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
