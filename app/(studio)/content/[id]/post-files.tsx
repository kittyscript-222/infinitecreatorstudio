"use client";
import { reportFailure } from "@/lib/failures";

import { useState } from "react";
import { Copy, Download } from "lucide-react";
import { type Draft } from "@/lib/ai/model";
import { download, exportSlides, subtitles } from "@/lib/render";
import { webVtt } from "@/lib/reel-subtitles";

export default function PostFiles({
  draft,
  version,
}: {
  draft: Draft;
  version: number;
}) {
  const [message, notify] = useState("");
  const [fallback, manual] = useState(false);
  const [busy, lock] = useState(false);
  const reel = draft.kind === "reel";
  async function copy() {
    manual(false);
    try {
      await navigator.clipboard.writeText(draft.caption);
      notify("Caption copied.");
    } catch (failure) {
      reportFailure("clipboard.copy", failure);
      manual(true);
      notify("Select the caption below and copy it from your device.");
    }
  }
  async function getFiles() {
    lock(true);
    notify("Preparing files…");
    try {
      if (reel) {
        const { zipSync, strToU8 } = await import("fflate");
        const srt = subtitles(draft);
        const archive = zipSync({
          "caption.txt": strToU8(draft.caption),
          "script.txt": strToU8(draft.lines.join("\n\n")),
          "script.srt": strToU8(srt),
          "script.vtt": strToU8(webVtt(srt)),
        });
        download(
          new Blob([new Uint8Array(archive)], { type: "application/zip" }),
          "reel-script-v" + version + ".zip",
        );
      } else {
        await exportSlides(draft, undefined, !!draft.story, (frame, total) =>
          notify("Preparing slide " + frame + " of " + total),
        );
      }
      notify("Download started for version " + version + ".");
    } catch (failure) {
      reportFailure("content.export", failure);
      notify(
        reel
          ? "Could not prepare this script. Please retry."
          : "Could not prepare slides. Check the background in the editor and retry.",
      );
    } finally {
      lock(false);
    }
  }
  return (
    <section className="panel fields" aria-label="Post files">
      <div className="eyebrow">Post manually · v{version}</div>
      <p className="hint">
        {reel
          ? "Get the script, post caption and script timings in SRT and WebVTT. Export the finished video and edited captions separately in Reel Studio."
          : "Download " +
            draft.lines.length +
            (draft.story ? " vertical Story frames" : " carousel slides") +
            " in order with the post caption. Check the images before sharing."}
      </p>
      <div className="actions-inline">
        <button type="button" disabled={busy} onClick={getFiles}>
          <Download size={16} />
          {reel
            ? "Download script files"
            : draft.story
              ? "Download Story files"
              : "Download carousel files"}
        </button>
        {draft.caption.trim() && (
          <button
            type="button"
            className="secondary"
            onClick={copy}
            disabled={busy}
          >
            <Copy size={16} />
            Copy caption
          </button>
        )}
      </div>
      {message && (
        <div className="hint" role="status">
          {message}
        </div>
      )}
      {fallback && (
        <textarea
          aria-label="Caption to copy"
          readOnly
          rows={5}
          onFocus={(e) => e.currentTarget.select()}
          value={draft.caption}
        />
      )}
    </section>
  );
}
