import type { Draft, SlideLayout } from "./ai/model";
import { draftSignature } from "./reconcile-draft";

export const slideDefaults: SlideLayout = {
  position: "middle",
  alignment: "inherit",
  scale: 100,
  shade: 67,
};
export function layoutAt(d: Pick<Draft, "style" | "lines">, i: number) {
  const layout = d.style.layouts?.[i] ?? slideDefaults;
  return {
    ...layout,
    alignment:
      layout.alignment === "inherit" ? d.style.alignment : layout.alignment,
    size: Math.round((d.style.size * layout.scale) / 100),
  };
}
export function arrangeLayouts(d: Draft, index: number, action: SlideAction) {
  if (!d.style.layouts) return;
  const ids = arrange(
    d.lines.map((_, i) => String(i)),
    index,
    action,
  );
  return ids?.lines.map((k) =>
    k === "" ? null : (d.style.layouts?.[Number(k)] ?? null),
  );
}
export function startEdits(data: Draft) {
  return { data, past: [] as Draft[], future: [] as Draft[], group: "", at: 0 };
}
type Edits = ReturnType<typeof startEdits>;

// The timeline is local to this editor. Server revisions and save responses
// don't consume undo steps. Group consecutive typing in one field.
export function edit(s: Edits, data: Draft, group: string, at: number): Edits {
  if (draftSignature(data) === draftSignature(s.data)) return s;
  const typing = group && group === s.group && at - s.at < 900;
  return {
    data,
    past: typing ? s.past : [...s.past.slice(-49), s.data],
    future: [],
    group,
    at,
  };
}
export function step(s: Edits, direction: "undo" | "redo"): Edits {
  const source = direction === "undo" ? "past" : "future";
  const target = source === "past" ? "future" : "past";
  const data = s[source].at(-1);
  if (!data) return s;
  return {
    ...s,
    data,
    group: "",
    [source]: s[source].slice(0, -1),
    [target]: [...s[target], s.data],
  };
}
export function savedEdit(s: Edits, submitted: Draft, saved: Draft): Edits {
  return s.data === submitted ? { ...s, data: saved, group: "" } : s;
}

export type SlideAction = "up" | "down" | "duplicate" | "remove" | "insert";
export function arrange(lines: string[], index: number, action: SlideAction) {
  if (index < 0 || index >= lines.length || !Number.isInteger(index)) return;
  const next = lines.slice();
  if (action === "remove") {
    if (lines.length <= 6) return;
    next.splice(index, 1);
    return { lines: next, index: Math.min(index, next.length - 1) };
  }
  if (action === "duplicate" || action === "insert") {
    if (lines.length >= 10) return;
    next.splice(index + 1, 0, action === "insert" ? "" : lines[index]);
    return { lines: next, index: index + 1 };
  }
  const to = index + (action === "up" ? -1 : 1);
  if (to < 0 || to >= lines.length) return;
  [next[index], next[to]] = [next[to], next[index]];
  return { lines: next, index: to };
}
