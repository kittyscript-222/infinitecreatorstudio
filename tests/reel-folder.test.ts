import { test } from "node:test";
import assert from "node:assert/strict";
import { exportQueue, type FolderQueue } from "../lib/reel-folder";

function fixture() {
  const files = new Map<string, string>();
  let full = false;
  const directory = {
    name: "reels",
    async getFileHandle(name: string, options?: { create: boolean }) {
      if (!files.has(name)) {
        if (!options?.create)
          throw new DOMException("missing", "NotFoundError");
        files.set(name, "");
      }
      return {
        async isSameEntry() {
          return true;
        },
        async getFile() {
          return { size: files.get(name)?.length };
        },
        async createWritable() {
          let pending = "";
          return {
            async write(data: string) {
              if (full && name.endsWith(".srt"))
                throw new DOMException("full", "QuotaExceededError");
              pending += data;
            },
            async close() {
              files.set(name, pending);
            },
            async abort() {},
          };
        },
      };
    },
    async removeEntry(name: string) {
      files.delete(name);
    },
  } as unknown as FileSystemDirectoryHandle;
  const queue: FolderQueue = {
    directory,
    clips: [0, 10].map((start) => ({
      start,
      length: 10,
      title: "Test",
      reason: "",
      words: [],
    })),
    mp4: true,
    done: 0,
    captions: 0,
  };
  const runs: number[] = [];
  const run = (controller = new AbortController(), stop = false) =>
    exportQueue(
      queue,
      controller.signal,
      async (clip, writer) => {
        runs.push(clip.start);
        await writer.write("video");
        if (stop && clip.start === 10) controller.abort();
        return { srt: clip.start === 0 ? "captions" : undefined };
      },
      () => {},
    );
  return {
    files,
    queue,
    runs,
    run,
    storage: (value: boolean) => {
      full = value;
    },
  };
}
test("stopping discards the unfinished reel and resuming skips committed clips", async () => {
  const { files, queue, runs, run } = fixture();
  await assert.rejects(run(new AbortController(), true), {
    name: "AbortError",
  });
  assert.equal(queue.done, 1);
  assert.deepEqual([...files.values()], ["video", "captions"]);
  await run();
  assert.deepEqual(runs, [0, 10, 10]);
  assert.equal(queue.done, 2);
  assert.equal(queue.captions, 1);
  assert.equal(files.get("Reel 02 - 10s.mp4"), "video");
});
test("resume retries a failed subtitle file without rendering its video twice", async () => {
  const { files, queue, runs, run, storage } = fixture();
  storage(true);
  await assert.rejects(run(), { name: "QuotaExceededError" });
  assert.deepEqual([...files.values()], ["video"]);
  storage(false);
  await run();
  assert.deepEqual(runs, [0, 10]);
  assert.equal(queue.done, 2);
  assert.equal(files.get("Reel 01 - 0s.srt"), "captions");
});
test("a conflicting file is left untouched", async () => {
  const { files, runs, run } = fixture();
  files.set("Reel 01 - 0s.mp4", "existing");
  await assert.rejects(run(), /already exists/);
  assert.deepEqual([...files.values()], ["existing"]);
  assert.deepEqual(runs, []);
});
