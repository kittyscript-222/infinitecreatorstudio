"use client";
import { useEffect, useRef, useState } from "react";
import { distance } from "@/lib/visual-match";
import { reportFailure } from "@/lib/failures";
type Photo = { id: string; label: string };
async function grid(id: string, signal: AbortSignal) {
  const res = await fetch("/api/images/" + id, {
    signal,
    cache: "no-store",
    redirect: "error",
  });
  if (!res.ok) throw new Error("Image unavailable");
  const image = await createImageBitmap(await res.blob(), {
    resizeWidth: 12,
    resizeHeight: 12,
    resizeQuality: "high",
  });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 12;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 12, 12);
    ctx.drawImage(image, 0, 0);
    return ctx.getImageData(0, 0, 12, 12).data;
  } finally {
    image.close();
  }
}
export default function Visual({ photos }: { photos: Photo[] }) {
  const [source, select] = useState(photos[0].id);
  const [results, set] = useState<Photo[]>([]);
  const [busy, scan] = useState(false);
  const [note, say] = useState("");
  const ref = useRef<AbortController | null>(null);
  useEffect(() => () => ref.current?.abort(), []);
  async function compare() {
    const job = new AbortController();
    ref.current = job;
    scan(true);
    set([]);
    say("Reading reference…");
    try {
      const sample = await grid(source, job.signal);
      const candidates = photos.filter((p) => p.id !== source);
      const matches: { p: Photo; delta: number }[] = [];
      let missed = 0;
      for (const [i, p] of candidates.entries()) {
        if (job.signal.aborted) return;
        say("Comparing " + (i + 1) + " of " + candidates.length + "…");
        try {
          matches.push({
            p,
            delta: distance(sample, await grid(p.id, job.signal)),
          });
        } catch (e) {
          if (job.signal.aborted) return;
          if (!missed++) reportFailure("library.visual", e);
        }
      }
      if (!job.signal.aborted) {
        set(
          matches
            .sort((a, b) => a.delta - b.delta)
            .slice(0, 4)
            .map((v) => v.p),
        );
        say(
          matches.length +
            " compared" +
            (missed ? " · " + missed + " unavailable" : ""),
        );
      }
    } catch (e) {
      if (!job.signal.aborted) {
        reportFailure("library.visual", e);
        say("Couldn’t read the reference. Try another image or browser.");
      }
    } finally {
      if (ref.current === job) {
        scan(false);
        ref.current = null;
      }
    }
  }
  return (
    <details className="panel">
      <summary>Find similar images</summary>
      <div className="fields">
        <p className="hint">
          Compare colour and composition on this device. Downloads the images in
          these results. The closest four appear first.
        </p>
        <label>
          Reference image
          <select
            value={source}
            disabled={busy}
            onChange={(e) => {
              select(e.target.value);
              set([]);
              say("");
            }}
          >
            {photos.map((p, i) => (
              <option key={p.id} value={p.id}>
                {i + 1} · {p.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => {
            if (busy) {
              ref.current?.abort();
              say("Cancelled.");
            } else void compare();
          }}
        >
          {busy ? "Cancel comparison" : "Compare images"}
        </button>
        <small role="status">{note}</small>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {results.map((p) => (
            <a key={p.id} href={"#photo-" + p.id}>
              <div
                style={{
                  aspectRatio: "4/5",
                  borderRadius: 10,
                  background: "center / cover url(/api/images/" + p.id + ")",
                }}
              />
              {p.label} ↓
            </a>
          ))}
        </div>
      </div>
    </details>
  );
}
