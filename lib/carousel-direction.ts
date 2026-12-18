import type { Draft } from "./ai/model";
import { contrast } from "./design";
import { slideDefaults } from "./draft-edits";
import { readableInk } from "./draft-polish";

export function artPlan(d: Draft, prompt: string, keep: number[]) {
  const q = prompt.toLowerCase(),
    style = { ...d.style };
  const luxury = /luxur|magazine|editorial|elegant/.test(q);
  const space = /minimal|white\s*space|negative space|airy|room|breath/.test(q);
  const fewer = /shorter|fewer words|less text|concise|trim/.test(q);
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
  const lines = d.lines.map((line, i) => {
    if (!fewer || keep.includes(i) || /["“”]/.test(line)) return line;
    return (
      line
        .replace(
          /^(?:as you (?:might |may )?know|let me (?:just )?say(?: that)?|here['’]s the thing|to be honest)[,.:! ]+\s*/i,
          "",
        )
        .replace(/\bin order to\b/gi, "to")
        .replace(/\bat this point in time\b/gi, "now")
        .trim() || line
    );
  });
  style.layouts = roles.map((role, i) => {
    const was = d.style.layouts?.[i] ?? slideDefaults;
    const hero = ["Opening", "Insight", "Next step"].includes(role);
    return {
      ...was,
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
  return { next: { ...d, style, lines }, roles, fewer, space };
}
