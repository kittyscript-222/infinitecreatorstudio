"use client";
import Directions from "../directions";
import { createDraft } from "../create";
import { reportFailure } from "@/lib/failures";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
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
  workspace,
  account,
  ai,
  storage,
  remove,
}: {
  workspace: string;
  account?: string;
  ai: boolean;
  rows: { id: string; data: Draft; sequence: number }[];
  storage: string;
  remove: (id: string, sequence: number) => Promise<boolean>;
}) {
  const router = useRouter();
  const [openings, select] = useState<Record<string, number>>({});
  const [hidden, setHidden] = useState<string[]>([]);
  const [viewHidden, show] = useState(false);
  const [busy, wait] = useState("");
  const [error, warn] = useState("");
  useEffect(() => {
    try {
      const list: unknown = JSON.parse(localStorage.getItem(storage) ?? "[]");
      if (Array.isArray(list))
        setHidden(list.filter((i) => typeof i === "string"));
    } catch (failure) {
      reportFailure("ideas.read", failure);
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
    } catch (failure) {
      reportFailure("ideas.persist", failure);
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
            const index = openings[id] ?? -1;
            const hook = d.variants[index] ?? d.lines[0];
            const suffix = id + (index === -1 ? "" : "&hook=" + index);
            const options = [d.lines[0], ...d.variants];

            const muted = hidden.includes(id);
            return (
              <article className="panel bank-card" key={id}>
                <div className="bank-tags">
                  <span className={d.intent}>{d.intent}</span>
                  <Icon size={16} />
                  {d.platform}
                  <span
                    title="Hook score based on length, questions, direct address and numbers"
                    aria-label="Hook score"
                  >
                    {hookScore(d.variants)}
                  </span>
                </div>
                <h2>“{hook}”</h2>
                <h3>{d.topic}</h3>
                <p>{d.caption}</p>
                {d.angle && (
                  <div className="bank-why">
                    <strong>Why it works</strong> · {d.angle}
                  </div>
                )}
                <div
                  role="group"
                  aria-label="Choose opening"
                  className="bank-openings"
                >
                  {options.map(
                    (v, i) =>
                      options.indexOf(v) === i && (
                        <button
                          key={i}
                          type="button"
                          aria-pressed={v === hook}
                          onClick={() =>
                            select((prev) => ({ ...prev, [id]: i - 1 }))
                          }
                        >
                          {i === 0 ? "Original" : "Alt " + i}
                        </button>
                      ),
                  )}
                </div>
                {options.map(
                  (v, i) =>
                    options.indexOf(v) === i &&
                    v !== hook && (
                      <button
                        key={i}
                        className="bank-alt"
                        onClick={() =>
                          select((prev) => ({ ...prev, [id]: i - 1 }))
                        }
                      >
                        {i === 0 ? "Original" : "Alt " + i} · {v}
                      </button>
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
                <Directions
                  key={hook}
                  source={[hook, d.caption].join("\n")}
                  platform={d.platform}
                  ai={ai}
                  idea={{ id, data: d }}
                  generate={(input) =>
                    createDraft(workspace, { ...input, account })
                  }
                />
                <Link className="blue" href={"/week?idea=" + id}>
                  Build a week from this idea →
                </Link>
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
                          "Archive this saved idea for the whole workspace? Owners and admins can restore it in Content library.",
                        )
                      )
                        return;
                      wait(id);
                      warn("");
                      try {
                        if (await remove(id, sequence)) {
                          router.refresh();
                          wait("");
                          return;
                        }
                      } catch (failure) {
                        reportFailure("ideas.update", failure);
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
                    href={"/carousels?from=" + suffix}
                  >
                    <LayoutGrid size={17} />
                    Carousel
                  </Link>
                  <Link
                    prefetch={false}
                    className="button secondary"
                    href={"/reels?from=" + suffix}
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
