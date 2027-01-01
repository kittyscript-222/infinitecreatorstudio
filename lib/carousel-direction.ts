import { templateFromPrompt } from "./carousel-templates";
import type { Draft } from "./ai/model";
import { contrast } from "./design";
import { slideDefaults } from "./draft-edits";
import { readableInk } from "./draft-polish";

const words = (line: string) => line.match(/\S+/g)?.length ?? 0;
export function tightenSlides(
  original: string[],
  keep: number[],
  target?: number,
) {
  const count = (lines: string[]) => lines.reduce((n, s) => n + words(s), 0);
  const before = count(original);
  const budget =
    target === undefined ? Infinity : Math.round((before * target) / 100);
  const lines = original.slice();
  let removed = 0;
  const protectedLine = (line: string, i: number) =>
    !i ||
    i === lines.length - 1 ||
    keep.includes(i) ||
    /["“”«»‘’]|\d|\b(?:except|if|unless|only|never|not|without|may|might|must|sometimes|could|should|cannot|always)\b/i.test(
      line,
    );
  const patterns: [RegExp, string][] = [
    [
      /^(?:as you (?:might |may )?know|let me (?:just )?say(?: that)?|here['’]s the thing|to be honest|at the end of the day|it is worth noting that|the fact of the matter is(?: that)?)[,.:! ]+\s*/i,
      "",
    ],
    [/\bin order to\b/gi, "to"],
    [/\bat this point in time\b/gi, "now"],
    [/\bdue to the fact that\b/gi, "because"],
    [/\bin the process of doing\b/gi, "doing"],
    [/^(.+[.!?])\s+\1$/i, "$1"],
  ];
  for (const [pattern, replacement] of patterns) {
    lines.forEach((line, i) => {
      if (removed >= budget || protectedLine(line, i)) return;
      const next = line.replace(pattern, replacement).trim();
      const change = words(line) - words(next);
      if (change > 0 && removed + change <= budget && words(next) >= 2) {
        lines[i] = next[0].toUpperCase() + next.slice(1);
        removed += change;
      }
    });
  }
  return { lines, removed, before, target };
}

export function artPlan(d: Draft, prompt: string, keep: number[]) {
  const q = prompt.toLowerCase(),
    style = { ...d.style };
  const template = templateFromPrompt(q);
  if (template) style.template = template;
  const luxury = /luxur|magazine|editorial|elegant/.test(q);
  const space = /minimal|white\s*space|negative space|airy|room|breath/.test(q);
  const fewer =
    /shorter|fewer words|less (?:text|copy|words)|concise|trim|shorten|(?:reduce|cut).{0,16}(?:text|words|copy|%)/.test(
      q,
    ) &&
    !/keep (?:all |the )?(?:copy|words|text)|do not (?:trim|cut|shorten)/.test(
      q,
    );
  const percent = q.match(/\b(\d{1,2})\s*%/);
  const target = percent ? Number(percent[1]) : undefined;
  const larger = /big|large|bolder|oversize/.test(q);
  const paper =
    q.match(/#[a-f\d]{6}\b/)?.[0] ??
    (/dark|black|midnight/.test(q)
      ? "#10141f"
      : luxury
        ? "#faf6ee"
        : /white background|light background/.test(q)
          ? "#ffffff"
          : style.palette[0]);
  if (/no photo|solid background|remove (the )?(photo|image)/.test(q))
    delete style.photo;
  const ink =
    contrast([paper, style.palette[1]]) < 4.5 || luxury
      ? readableInk(paper)
      : style.palette[1];
  const accent = luxury ? "#865530" : style.palette[2];
  style.palette = [paper, ink, contrast([paper, accent]) < 3 ? ink : accent];
  style.fonts = /sans|modern/.test(q)
    ? "Sans"
    : /mono/.test(q)
      ? "Mono"
      : luxury || /serif/.test(q)
        ? "Serif"
        : style.fonts;
  style.alignment = /cent(er|re)/.test(q)
    ? "center"
    : luxury || /left/.test(q)
      ? "left"
      : style.alignment;
  style.size = Math.min(
    114,
    larger ? Math.max(92, style.size + 12) : Math.max(68, style.size),
  );
  const roles = d.lines.map((_, i) =>
    i === 0
      ? "Opening"
      : i === d.lines.length - 1
        ? "Next step"
        : i === 1
          ? "Problem"
          : i === d.lines.length - 2
            ? "Application"
            : i === 2
              ? "Insight"
              : i === d.lines.length - 3
                ? "Evidence"
                : d.mode === "List"
                  ? "Step " + (i - 2)
                  : d.mode === "Story"
                    ? "Scene"
                    : "Explanation",
  );
  const changes = tightenSlides(d.lines, keep, fewer ? target : 0);
  const lines = changes.lines;
  style.layouts = roles.map((role, i) => {
    const was = d.style.layouts?.[i] ?? slideDefaults;
    const hero = ["Opening", "Insight", "Next step"].includes(role);
    return {
      ...was,
      ...(template ? { template: undefined } : {}),
      shade: Math.max(60, was.shade),
      scale: hero ? (space ? 108 : 118) : space ? 84 : 100,
      alignment: "inherit",
      position:
        role === "Opening" && luxury
          ? "bottom"
          : hero
            ? "middle"
            : space || luxury
              ? "top"
              : was.position,
    };
  });
  return { next: { ...d, style, lines }, roles, fewer, space, changes };
}
