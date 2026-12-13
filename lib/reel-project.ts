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

// Existing v1 browser copies only have a timestamp. Portable backups do not
// carry a storage revision, even when exported from an open device copy.
type DeviceCopy = ReelProject & { revision?: string };
export function revisionOf(copy?: DeviceCopy) {
  return copy ? (copy.revision ?? "v1:" + copy.saved) : null;
}
export class CopyConflict extends Error {
  constructor(readonly latest: string | null) {
    super(
      latest === null
        ? "The saved copy was removed. Your open edit is unchanged."
        : "The saved copy changed in another tab. Your open edit is unchanged. Download a backup before opening the newer copy.",
    );
  }
}

// Keep the comparison and mutation in the same readwrite transaction. A
// concurrent save or delete cannot slip between them. Only acknowledge a
// write once it commits, including disk quota checks.
export async function localProject(
  key: string,
  change?: { expected: string | null; project: ReelProject | null },
) {
  const db = await database();
  try {
    return await new Promise<DeviceCopy | undefined>((resolve, reject) => {
      const tx = db.transaction("cuts", change ? "readwrite" : "readonly");
      const store = tx.objectStore("cuts");
      const request = store.get(key);
      let result: DeviceCopy | undefined;
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve(result);
      request.onsuccess = () => {
        result = request.result;
        if (!change) return;
        const latest = revisionOf(result);
        if (change.expected !== latest) {
          reject(new CopyConflict(latest));
          return;
        }
        try {
          if (change.project) {
            result = { ...change.project, revision: crypto.randomUUID() };
            store.put(result, key);
          } else {
            result = undefined;
            store.delete(key);
          }
        } catch (error) {
          tx.abort();
          reject(error);
        }
      };
    });
  } finally {
    db.close();
  }
}

export async function restoreProject(
  key: string,
  current: Draft,
  quick = false,
) {
  const data = await localProject(key);
  if (!data) throw new CopyConflict(null);
  if (data.version !== 1) throw Error("Missing project");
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
