import { UserError } from "./user-error";
// Keep the file capability on the main thread. The encoder can send one
// positioned write at a time, including container header repairs at the end.
import type { StreamTargetChunk } from "mediabunny";

type Picker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle>;
export function savePicker() {
  return (window as Window & { showSaveFilePicker?: Picker })
    .showSaveFilePicker;
}

export async function chooseOutput(mp4: boolean, signal: AbortSignal) {
  const pick = savePicker();
  if (!pick)
    throw new UserError("Turn off direct saving and try a normal download.");
  const ext = mp4 ? "mp4" : "webm";
  const handle = await pick.call(window, {
    suggestedName: "reel." + ext,
    types: [
      {
        description: ext.toUpperCase() + " video",
        accept: { ["video/" + ext]: ["." + ext] },
      },
    ],
  });
  signal.throwIfAborted();
  if (!handle.name.toLowerCase().endsWith("." + ext))
    throw new UserError("Choose a file ending in ." + ext + ".");
  const writer = await handle.createWritable();
  return { handle, writer };
}

export function encodeToPort(port: MessagePort) {
  return new WritableStream<StreamTargetChunk>({
    write(chunk) {
      return new Promise<void>((resolve, reject) => {
        port.onmessage = ({ data }) =>
          data === true
            ? resolve()
            : reject(
                new UserError(
                  "Could not write the video. Check free space and file permissions.",
                ),
              );
        // The muxer may reuse the backing buffer, so only transfer our copy.
        const data = chunk.data.slice();
        port.postMessage({ ...chunk, data }, [data.buffer]);
      });
    },
    close() {
      port.close();
    },
  });
}

export function writeToDisk(
  port: MessagePort,
  writer: { write(chunk: StreamTargetChunk): Promise<void> },
  activity: () => void,
) {
  port.onmessage = async ({ data }: MessageEvent<StreamTargetChunk>) => {
    try {
      await writer.write(data);
      activity();
      port.postMessage(true);
    } catch {
      port.postMessage(false);
    }
  };
}
