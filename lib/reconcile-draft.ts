import type { Draft } from "./ai/model";

// A revision belongs to the data returned with it. The history listing can
// finish later than the draft query, and can already contain a newer save.
export type Revision = { version: number; data: Draft };
export function withCurrent(current: Revision, older: Revision[]) {
  return [
    current,
    ...older.filter((row) => row.version < current.version),
  ].slice(0, 20);
}

export type Difference = { label: string; mine: string; saved: string };
export function reconcileDraft(
  base: Draft,
  mine: Draft,
  saved: Draft,
  takeSaved = false,
) {
  const conflicts: Difference[] = [];
  function combine<T>(label: string, original: T, local: T, remote: T) {
    const a = JSON.stringify(original),
      b = JSON.stringify(local),
      c = JSON.stringify(remote);
    if (b === a) return remote;
    if (b === c || c === a) return local;
    conflicts.push({
      label,
      mine: typeof local === "string" ? local : b,
      saved: typeof remote === "string" ? remote : c,
    });
    return takeSaved ? remote : local;
  }
  const reader = (d: Draft) => ({ avatarId: d.avatarId, reader: d.reader });
  const timing = (d: Draft) => ({ duration: d.duration, cuts: d.cuts ?? null });
  const local = mine.style,
    old = base.style,
    remote = saved.style;
  // Slides have no persistent IDs. A moved line makes a positional merge
  // unsafe because choosing a single conflicting field can duplicate it.
  const moved = (draft: Draft) =>
    draft.kind === "carousel" &&
    draft.lines.some(
      (line, i) => line !== base.lines[i] && base.lines.includes(line),
    );
  // Keep layouts attached to copy across structural edits. A concurrent
  // layout edit and reorder must be resolved as a unit.
  const pack = (d: Draft) => ({
    lines: d.lines,
    layouts: d.style.layouts ?? null,
  });
  const structural = [mine, saved].some(
    (d) => d.lines.length !== base.lines.length || moved(d),
  );
  const grouped =
    structural && (old.layouts || local.layouts || remote.layouts)
      ? combine("Slides and layout", pack(base), pack(mine), pack(saved))
      : undefined;
  const draft: Draft = {
    ...saved,
    ...combine("Customer profile", reader(base), reader(mine), reader(saved)),
    // Keep timing together so a shorter script never inherits incompatible cuts.
    ...combine(
      "Length and cue times",
      timing(base),
      timing(mine),
      timing(saved),
    ),
    caption: combine("Caption", base.caption, mine.caption, saved.caption),
    lines: grouped
      ? grouped.lines
      : base.lines.length === mine.lines.length &&
          saved.lines.length === mine.lines.length &&
          !moved(mine) &&
          !moved(saved)
        ? mine.lines.map((line, i) =>
            combine(
              (mine.kind === "reel" ? "Beat " : "Slide ") + (i + 1),
              base.lines[i],
              line,
              saved.lines[i],
            ),
          )
        : combine("Sequence", base.lines, mine.lines, saved.lines),
    style: {
      layouts:
        (grouped
          ? grouped.layouts
          : combine(
              "Slide layout",
              old.layouts ?? null,
              local.layouts ?? null,
              remote.layouts ?? null,
            )) ?? undefined,
      template:
        combine(
          "Carousel template",
          old.template ?? null,
          local.template ?? null,
          remote.template ?? null,
        ) ?? undefined,
      byline:
        combine(
          "Profile label",
          old.byline ?? null,
          local.byline ?? null,
          remote.byline ?? null,
        ) ?? undefined,
      fonts: combine("Typeface", old.fonts, local.fonts, remote.fonts),
      alignment: combine(
        "Alignment",
        old.alignment,
        local.alignment,
        remote.alignment,
      ),
      size: combine("Type size", old.size, local.size, remote.size),
      palette: local.palette.map((color, i) =>
        combine(
          ["Paper", "Ink", "Accent"][i],
          old.palette[i],
          color,
          remote.palette[i],
        ),
      ),
      photo:
        combine(
          "Background photo",
          old.photo ?? null,
          local.photo ?? null,
          remote.photo ?? null,
        ) ?? undefined,
    },
  };
  return { draft, conflicts };
}

// Compare only editable fields, treating an absent optional value the same as
// an empty value and ignoring JSONB key ordering.
export function draftSignature(d: Draft) {
  const { fonts, alignment, size, palette, photo } = d.style;
  return JSON.stringify([
    d.avatarId ?? null,
    d.lines,
    d.caption,
    d.duration,
    d.cuts,
    fonts,
    alignment,
    size,
    palette,
    photo,
    d.style.template,
    d.style.byline,
    d.style.layouts?.map((l) =>
      l
        ? [
            l.template,
            l.scene,
            l.position,
            l.alignment,
            l.scale,
            l.shade,
            l.focusX ?? 50,
            l.focusY ?? 50,
          ]
        : null,
    ),
  ]);
}
