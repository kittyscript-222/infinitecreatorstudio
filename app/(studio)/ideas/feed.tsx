"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Bookmark,
  Camera,
  Music2,
  Play,
  LayoutGrid,
  Video,
  X,
} from "lucide-react";
import type { Draft } from "@/lib/ai/model";
import { hookScore } from "@/lib/radar";
const icons = { Instagram: Camera, TikTok: Music2, YouTube: Play };

export default function Feed({
  rows,
  storage,
  remove,
}: {
  rows: { id: string; data: Draft; sequence: number }[];
  storage: string;
  remove: (id: string, sequence: number) => Promise<boolean>;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [viewHidden, show] = useState(false);
  const [busy, wait] = useState("");
  const [error, warn] = useState("");
  useEffect(() => {
    try {
      const list: unknown = JSON.parse(localStorage.getItem(storage) ?? "[]");
      if (Array.isArray(list))
        setHidden(list.filter((i) => typeof i === "string"));
    } catch {
      /* Browser storage is optional. */
    }
  }, [storage]);
  function toggle(id: string) {
    const next = hidden.includes(id)
      ? hidden.filter((i) => i !== id)
      : [...hidden, id].slice(-500);
    setHidden(next);
    try {
      localStorage.setItem(storage, JSON.stringify(next));
    } catch {
      warn("Hidden cards will reappear when you reload.");
    }
  }
  const count = rows.filter((r) => hidden.includes(r.id)).length;
  return (
    <>
      {count > 0 && (
        <button
          className="secondary small mb-4"
          onClick={() => show(!viewHidden)}
        >
          {viewHidden ? "Hide again" : "Show hidden (" + count + ")"}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="bank-grid">
        {rows
          .filter((r) => viewHidden || !hidden.includes(r.id))
          .map(({ id, data: d, sequence }) => {
            const Icon = icons[d.platform];
            const index = Number(d.radarKey?.split(":").at(-1));
            const muted = hidden.includes(id);
            return (
              <article className="panel bank-card" key={id}>
                <div className="bank-tags">
                  <span className={d.intent}>{d.intent}</span>
                  <Icon size={16} />
                  {d.platform}
                  <span title="Trend Radar hook score" aria-label="Hook score">
                    {hookScore(d.variants)}
                  </span>
                </div>
                <h2>“{d.lines[0]}”</h2>
                <h3>{d.topic}</h3>
                <p>{d.caption}</p>
                {d.angle && (
                  <div className="bank-why">
                    <strong>Why it works</strong> · {d.angle}
                  </div>
                )}
                {d.variants.map(
                  (v, i) =>
                    i !== index && (
                      <div className="bank-alt" key={i}>
                        Alt · {v}
                      </div>
                    ),
                )}
                {d.links.length > 0 && (
                  <details>
                    <summary>Research sources</summary>
                    {d.links.map((url) => (
                      <a
                        key={url}
                        className="blue block"
                        target="_blank"
                        rel="noreferrer"
                        href={url}
                      >
                        {new URL(url).hostname} ↗
                      </a>
                    ))}
                  </details>
                )}
                <div className="bank-actions">
                  <Link href={"/content/" + id} title="Review & history">
                    {d.mode === "Teach" ? "Talking head" : d.mode}
                  </Link>
                  <button
                    className="bank-icon"
                    title={
                      muted ? "Show on this device" : "Hide on this device"
                    }
                    aria-label={
                      muted ? "Show on this device" : "Hide on this device"
                    }
                    onClick={() => toggle(id)}
                  >
                    {muted ? "Show" : <X size={18} />}
                  </button>
                  <button
                    className="bank-icon"
                    disabled={!!busy}
                    title="Remove from Idea Bank"
                    aria-label="Remove from Idea Bank"
                    onClick={async () => {
                      if (
                        !confirm(
                          "Archive this saved idea for the whole workspace? Owners and admins can restore it in Content library. The original trend stays available.",
                        )
                      )
                        return;
                      wait(id);
                      warn("");
                      try {
                        if (await remove(id, sequence)) {
                          window.location.reload();
                          return;
                        }
                      } catch {
                        /* A dropped response may have committed. */
                      }
                      wait("");
                      warn(
                        "Could not confirm removal. Reload to check the latest version.",
                      );
                    }}
                  >
                    <Bookmark size={18} fill="currentColor" />
                  </button>
                  <Link
                    prefetch={false}
                    className="button secondary"
                    href={"/carousels?from=" + id}
                  >
                    <LayoutGrid size={17} />
                    Carousel
                  </Link>
                  <Link
                    prefetch={false}
                    className="button secondary"
                    href={"/reels?from=" + id}
                  >
                    <Video size={18} />
                    Reel script
                  </Link>
                </div>
              </article>
            );
          })}
      </div>
    </>
  );
}
