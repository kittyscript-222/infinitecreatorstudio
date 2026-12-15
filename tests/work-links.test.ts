import assert from "node:assert/strict";
import test from "node:test";
import { formatName, workPath } from "../lib/work-links";
import { footageError } from "../app/footage";

test("studio search opens editable work in the right editor and protects review links", () => {
  for (const kind of ["carousel", "reel", "idea", "trend"] as const) {
    const item = { id: "sample", kind };
    for (const review of ["review", "approved"] as const)
      assert.equal(workPath({ ...item, review }), "/content/sample");
    for (const review of ["changes", "draft"] as const)
      assert.equal(
        workPath({ ...item, review }),
        kind === "carousel" || kind === "reel"
          ? "/" + kind + "s/sample"
          : "/content/sample",
      );
  }
  assert.equal(formatName({ kind: "carousel", story: true }), "Story");
});
test("Home accepts up to ten non-empty video files together", () => {
  const clip = new File(["video"], "clip.webm", { type: "video/webm" });
  assert.ok(footageError([]));
  assert.equal(footageError(Array(10).fill(clip)), "");
  assert.ok(footageError(Array(11).fill(clip)));
  assert.ok(
    footageError([
      clip,
      new File(["text"], "note.txt", { type: "text/plain" }),
    ]),
  );
  assert.ok(footageError([new File([], "empty.webm", { type: "video/webm" })]));
});
