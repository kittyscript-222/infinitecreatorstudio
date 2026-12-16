"use client";
import { useState } from "react";
import Link from "next/link";
import type { Brain } from "@/lib/intelligence";
import type { voicePatterns } from "@/lib/voice-patterns";
export default function Memory({
  initial,
  patterns,
}: {
  initial: Brain | null;
  patterns: ReturnType<typeof voicePatterns>;
}) {
  const [text, set] = useState(initial?.styleNotes ?? "");
  const [restore, archive] = useState(!!initial?.previous?.length);
  return (
    <div className="fields">
      <label>
        Writing preferences
        <textarea
          name="styleNotes"
          value={text}
          onChange={(e) => set(e.target.value)}
          placeholder="Use a short opening. Show the process before the result."
          maxLength={500}
          rows={3}
        />
      </label>
      {patterns.map((p) => (
        <article className="panel fields" key={p.note}>
          <strong>{p.note}</strong>
          <small>
            Seen in {p.count} of {p.total} changed openings from recent drafts
            marked for learning.
          </small>
          <div className="actions-inline">
            {p.ids.map((id, i) => (
              <Link
                className="blue"
                target="_blank"
                key={id}
                href={"/content/" + id}
              >
                Example {i + 1} ↗
              </Link>
            ))}
          </div>
          <button
            type="button"
            className="secondary small"
            disabled={
              text.includes(p.note) || text.length + p.note.length + 1 > 500
            }
            onClick={() => set([text, p.note].filter(Boolean).join("\n"))}
          >
            {text.includes(p.note) ? "Added to preferences" : "Add suggestion"}
          </button>
        </article>
      ))}
      <label className="check">
        <input
          type="checkbox"
          name="remember"
          checked={restore}
          onChange={(e) => archive(e.target.checked)}
        />
        Keep up to three earlier writing preferences for this profile. Saving
        with this off clears earlier versions.
      </label>
      {restore &&
        initial?.previous?.map((v, i) => (
          <details key={i}>
            <summary>Previous preferences · {i + 1}</summary>
            <p>{v}</p>
            <button
              type="button"
              className="secondary small"
              onClick={() => set(v)}
            >
              Restore in editor
            </button>
          </details>
        ))}
      <small>
        Save Brand Brain to confirm changes. Only current preferences are
        included when you enable Claude below.
      </small>
    </div>
  );
}
