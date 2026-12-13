import { cutDuration } from "./reel-timeline";
import { beats, editable, type Draft } from "./ai/model";
import type { Shot, Source } from "./rough-cut";
import type { Settings, Word } from "./edit";
import { z } from "zod";

export type FinishState = { settings: Settings; music?: File; words: Word[] };
export type ReelProject = {
  version: 1;
  saved: number;
  draft: z.infer<typeof editable>;
  sources: Omit<Source, "url">[];
  shots: Shot[];
  finish: FinishState;
  focus: number;
  punch: boolean;
  mp4: boolean;
};

export function projectKey(user: string, workspace: string, reel: string) {
  return JSON.stringify([user, workspace, reel]);
}
export function validTimeline(
  shots: Shot[],
  durations: number[],
  timing: { start: number; end: number }[],
  quick = false,
) {
  if (
    !shots.length ||
    shots.length > 256 ||
    !durations.length ||
    durations.length > 10
  )
    return false;
  const lengths = timing.map(() => 0);
  let previous = 0;
  for (const s of shots) {
    if (
      !Number.isInteger(s.source) ||
      !Number.isFinite(durations[s.source]) ||
      !Number.isInteger(s.beat) ||
      !timing[s.beat] ||
      (!quick && s.beat < previous) ||
      !Number.isFinite(s.start) ||
      s.start < 0 ||
      !Number.isFinite(s.length) ||
      s.length <= 0 ||
      s.start + s.length > durations[s.source] + 0.001
    )
      return false;
    previous = s.beat;
    lengths[s.beat] += s.length;
  }
  if (quick) return cutDuration(shots) >= 0.25 && cutDuration(shots) <= 60;
  return timing.every(
    (b, i) => Math.abs(lengths[i] - (b.end - b.start)) < 0.002,
  );
}

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("ics-reel-projects", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("cuts");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

// IndexedDB structured clones File objects without converting video to base64.
// Wait for commit, including disk quota failures, before reporting success.
export async function localProject(
  key: string,
  action: "read" | "exists" | "remove" | "write",
  project?: ReelProject,
) {
  const db = await database();
  try {
    return await new Promise<ReelProject | boolean | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(
          "cuts",
          action === "read" || action === "exists" ? "readonly" : "readwrite",
        );
        const store = tx.objectStore("cuts");
        const request =
          action === "read"
            ? store.get(key)
            : action === "exists"
              ? store.count(key)
              : action === "remove"
                ? store.delete(key)
                : store.put(project, key);
        tx.onabort = () => reject(tx.error);
        tx.oncomplete = () =>
          resolve(
            action === "exists"
              ? !!request.result
              : action === "read"
                ? request.result
                : undefined,
          );
      },
    );
  } finally {
    db.close();
  }
}

export async function restoreProject(
  key: string,
  current: Draft,
  quick = false,
) {
  const data = await localProject(key, "read");
  if (!data || typeof data === "boolean" || data.version !== 1)
    throw Error("Missing project");
  const saved = editable.parse(data.draft);
  const draft = { ...current, ...saved, cuts: saved.cuts };
  if (
    draft.lines.length !== 5 ||
    !validTimeline(
      data.shots,
      data.sources.map((s) => s.duration),
      beats(draft),
      quick,
    ) ||
    data.sources.some(
      (s) =>
        !(s.file instanceof File) ||
        !s.samples.length ||
        s.samples.some(
          (frame) => !frame.image.startsWith("data:image/jpeg;base64,"),
        ),
    )
  )
    throw Error("Invalid local edit");
  return { data, draft };
}
