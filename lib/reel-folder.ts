import type { Moment } from "./reel-moments";
import { UserError } from "./user-error";

type Picker = (options: {
  mode: "readwrite";
}) => Promise<FileSystemDirectoryHandle>;
export function folderPicker() {
  return (window as Window & { showDirectoryPicker?: Picker })
    .showDirectoryPicker;
}

export type FolderQueue = {
  directory: FileSystemDirectoryHandle;
  clips: Moment[];
  mp4: boolean;
  done: number;
  captions: number;
  pending?: string;
};

export async function createQueue(
  clips: Moment[],
  mp4: boolean,
  signal: AbortSignal,
): Promise<FolderQueue> {
  const pick = folderPicker();
  if (!pick)
    throw new UserError("Use the individual HD downloads in this browser.");
  const parent = await pick.call(window, { mode: "readwrite" });
  signal.throwIfAborted();
  const directory = await parent.getDirectoryHandle(
    "Studio reels " + crypto.randomUUID().slice(0, 12),
    { create: true },
  );
  return { directory, clips, mp4, done: 0, captions: 0 };
}

// Use a fresh file for each attempt. Never overwrite a completed render or
// a file the user added to the folder while the queue was paused.
async function writeFile(
  directory: FileSystemDirectoryHandle,
  name: string,
  signal: AbortSignal,
  write: (writer: FileSystemWritableFileStream) => Promise<void>,
) {
  signal.throwIfAborted();
  try {
    await directory.getFileHandle(name);
    throw new UserError(
      "A file with this name already exists. Move it out of the export folder before resuming.",
    );
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "NotFoundError"))
      throw error;
  }
  signal.throwIfAborted();
  const handle = await directory.getFileHandle(name, { create: true });
  let writer: FileSystemWritableFileStream | undefined;
  try {
    writer = await handle.createWritable();
    signal.throwIfAborted();
    await write(writer);
    signal.throwIfAborted();
    await writer.close();
  } catch (error) {
    await writer?.abort().catch(() => {});
    // Only discard the empty placeholder created by this attempt.
    try {
      const current = await directory.getFileHandle(name);
      if (
        (await current.isSameEntry(handle)) &&
        !(await current.getFile()).size
      )
        await directory.removeEntry(name);
    } catch {
      /* Permission may have been revoked. */
    }
    throw error;
  }
}

export async function exportQueue(
  q: FolderQueue,
  signal: AbortSignal,
  encode: (
    clip: Moment,
    writer: FileSystemWritableFileStream,
  ) => Promise<{ srt?: string }>,
  progress: (completed: number) => void,
) {
  while (q.done < q.clips.length) {
    signal.throwIfAborted();
    const clip = q.clips[q.done];
    const base =
      "Reel " +
      String(q.done + 1).padStart(2, "0") +
      " - " +
      Math.round(clip.start) +
      "s";
    if (!q.pending) {
      let captions: string | undefined;
      await writeFile(
        q.directory,
        base + (q.mp4 ? ".mp4" : ".webm"),
        signal,
        async (writer) => {
          captions = (await encode(clip, writer)).srt;
        },
      );
      q.pending = captions;
    }
    // If saving the sidecar fails, resume from that step without re-encoding.
    if (q.pending) {
      const text = q.pending;
      await writeFile(q.directory, base + ".srt", signal, (writer) =>
        writer.write(text),
      );
      q.pending = undefined;
      q.captions++;
    }
    q.done++;
    progress(q.done);
  }
}
