import type { Draft } from "./ai/model";
import { slideDefaults } from "./draft-edits";

export const compositions = [
  "Classic",
  "Cover",
  "Highlight",
  "Notebook",
  "Photo strip",
  "Message",
] as const;
export type Composition = (typeof compositions)[number];
export const collections = ["Studio mix", ...compositions] as const;
type Deck = Pick<Draft, "lines" | "style">;

export function compositionAt(d: Deck, i: number): Composition {
  const choice =
    d.style.layouts?.[i]?.template ?? d.style.template ?? "Classic";
  if (choice !== "Studio mix") return choice;
  if (!i) return "Cover";
  if (i === d.lines.length - 1) return "Message";
  const sequence = ["Highlight", "Notebook", "Photo strip", "Cover"] as const;
  return sequence[(i - 1) % sequence.length];
}

export function setSlideTemplate(d: Deck, i: number, template?: Composition) {
  return d.lines.map((_, j) => {
    const current = d.style.layouts?.[j];
    if (i !== j) return current ?? null;
    if (!template && !current) return null;
    return { ...(current ?? slideDefaults), template };
  });
}

export function templateFromPrompt(prompt: string) {
  if (/studio mix|scrapbook|canva|mixed templates/i.test(prompt))
    return "Studio mix";
  return compositions.find((name) =>
    new RegExp("\\b" + name + "(?: layout| template)\\b", "i").test(prompt),
  );
}
