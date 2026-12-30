import type { Draft } from "./ai/model";
import { slideDefaults } from "./draft-edits";

export const covers = [
  "Big number",
  "Wishlist",
  "Notebook",
  "Photo dump",
  "Camera roll",
  "Photo Booth",
  "Digital reset",
  "Story ideas",
  "Sticky note",
] as const;
export type Cover = (typeof covers)[number];
export const compositions = ["Classic", ...covers] as const;
export type Composition = (typeof compositions)[number];
export const collections = ["Studio mix", ...compositions] as const;
export const scenes = [
  "Pavement",
  "Flat lay",
  "Mirror",
  "Weekend",
  "Sunset",
  "Park",
  "Desk",
  "City",
  "Coffee",
] as const;
export const examples: Record<Cover, string> = {
  "Big number":
    "If you only had time for\n3 posts\na week to grow your brand, here’s what to post",
  Wishlist: "My\nWishlist\nfor April",
  Notebook: "Hidden\nCanva\nelements",
  "Photo dump": "the\nweekend\ndump",
  "Camera roll": "a little look at\nDecember\nthrough my camera roll",
  "Photo Booth":
    "My morning reset\nBefore I post\nGet outside. Save one idea. Record a voice note.",
  "Digital reset": "Detox your digital life\n6 ways to cut screen\nstress",
  "Story ideas": "6\nStory\nideas that actually get replies",
  "Sticky note": "You don’t need more\nfollowers\nYou need more clients.",
};
type Deck = Pick<Draft, "style" | "lines">;
export function compositionAt(d: Deck, i: number): Composition {
  const choice =
    d.style.layouts?.[i]?.template ?? d.style.template ?? "Classic";
  if (choice !== "Studio mix") return choice;
  if (i === d.lines.length - 1) return "Sticky note";
  return covers[i % covers.length];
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
  if (/studio mix|scrapbook|canva style|mixed templates/i.test(prompt))
    return "Studio mix";
  return compositions.find((name) =>
    new RegExp("\\b" + name + "(?: layout| template)\\b", "i").test(prompt),
  );
}
