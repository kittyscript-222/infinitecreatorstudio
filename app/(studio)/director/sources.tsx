"use client";
import VoiceNote from "../voice-note";
import { classifyStory, shelves } from "@/lib/story-vault";
import { useState } from "react";
import {
  categories,
  findSources,
  type SourceNote,
} from "@/lib/creative-memory";
import { Edit } from "./form";

function Fields({ note }: { note?: SourceNote }) {
  const [category, choose] = useState<string>(note?.category ?? "Post");
  const [shelf, sort] = useState<string>(note?.shelf ?? "");
  const [text, set] = useState(note?.text ?? "");
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  return (
    <>
      <input type="hidden" name="source" value={note?.id ?? ""} />
      {!note && category !== "Personal story" && (
        <button
          type="button"
          className="secondary small"
          onClick={() => choose("Personal story")}
        >
          Record or write a story
        </button>
      )}
      <label>
        Source name
        <input
          required
          name="title"
          maxLength={90}
          defaultValue={note?.title}
          placeholder="September client questions"
        />
      </label>
      <label>
        Source type
        <select
          name="category"
          value={category}
          onChange={(e) => choose(e.target.value)}
        >
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      {category === "Personal story" && (
        <>
          <label>
            Story collection
            <select value={shelf} onChange={(e) => sort(e.target.value)}>
              <option value="">Automatic · {classifyStory(text)}</option>
              {shelves.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <input
              type="hidden"
              name="shelf"
              value={shelf || classifyStory(text)}
            />
          </label>
          <small>
            Record a scene, decision or lesson. Remove names and private details
            before saving. Approved stories can also appear as post ideas when
            sharing is on.
          </small>
          <VoiceNote value={text} apply={set} brief disabled={busy} />
        </>
      )}
      <label>
        Import plain text or Markdown
        <input
          type="file"
          disabled={busy}
          accept=".txt,.md,text/plain,text/markdown"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (!/\.(txt|md)$/i.test(file.name) || file.size > 256000)
              return warn("Choose a .txt or .md file under 250 KB.");
            if (text && !window.confirm("Replace the excerpt in this form?"))
              return;
            wait(true);
            try {
              const body = new TextDecoder("utf-8", { fatal: true }).decode(
                await file.arrayBuffer(),
              );
              if (body.includes("\0")) throw Error();
              set(body);
              warn(
                body.length > 2400
                  ? "Select the relevant excerpt by shortening the text below."
                  : "",
              );
            } catch {
              warn("Choose a UTF-8 text file or paste a passage below.");
            } finally {
              wait(false);
            }
          }}
        />
      </label>
      {error && <small role="status">{error}</small>}
      <label>
        Excerpt · {text.length} / 2,400
        <textarea
          required
          name="text"
          rows={6}
          value={text}
          disabled={busy}
          onChange={(e) => {
            set(e.target.value);
            warn("");
          }}
          placeholder="Paste an approved passage. Separate unrelated points with a blank line."
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={note?.enabled ?? false}
        />
        Allow matching passages in Claude drafts when Brand Brain is enabled
      </label>
      <div className="actions-inline">
        <button
          disabled={busy || text.trim().length < 12 || text.length > 2400}
        >
          {note ? "Save changes" : "Add source"}
        </button>
        {note && (
          <button
            formNoValidate
            className="secondary"
            name="remove"
            value="yes"
          >
            Remove
          </button>
        )}
      </div>
    </>
  );
}
export default function Sources({
  workspace,
  account,
  revision,
  notes,
  enabled,
}: {
  workspace: string;
  account: string;
  revision: number;
  notes: SourceNote[];
  enabled: boolean;
}) {
  const [topic, search] = useState("");
  const [collection, filter] = useState("");
  const matches = findSources(notes, topic);
  const scope = { workspace, account, revision, section: "files" };
  return (
    <details className="panel">
      <summary>Brand library · {notes.length} of 12 sources</summary>
      <div className="fields">
        <h3>Story vault</h3>
        <p>
          Save a voice note, transcript or observation. Only approve stories you
          can use in public content.
        </p>
        <p>
          Save excerpts you have permission to use. Remove names and sensitive
          details. Managers on this profile can read saved sources. The original
          file stays on your device.
        </p>
        <p className="hint">
          {enabled
            ? "Claude can receive up to two approved paragraphs that match your topic."
            : "Sharing is off. Enable notes below to use approved passages in Claude drafts."}{" "}
          Research searches never use these excerpts.
        </p>
        {notes.length < 12 && (
          <details>
            <summary>Add an excerpt</summary>
            <Edit {...scope}>
              <Fields key={revision} />
            </Edit>
          </details>
        )}
        {notes.length > 0 && (
          <>
            <label>
              Preview matches for a topic
              <input
                value={topic}
                onChange={(e) => search(e.target.value)}
                maxLength={1800}
                placeholder="Try a topic you write about"
              />
            </label>
            {topic.trim() && (
              <div aria-live="polite">
                {matches.length
                  ? matches.map((m) => (
                      <article className="inset" key={m.id}>
                        <strong>
                          {notes.find((n) => n.id === m.id)?.title}
                        </strong>
                        <p
                          className="hint"
                          style={{ overflowWrap: "anywhere" }}
                        >
                          Matched on {m.common.slice(0, 5).join(", ")}
                        </p>
                        <p style={{ overflowWrap: "anywhere" }}>{m.text}</p>
                      </article>
                    ))
                  : "No approved match. Try a more specific topic."}
              </div>
            )}
            <label>
              Browse your library
              <select
                value={collection}
                onChange={(e) => filter(e.target.value)}
              >
                <option value="">All sources</option>
                {shelves.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            {collection && !notes.some((n) => n.shelf === collection) && (
              <small>No saved stories in this collection yet.</small>
            )}
            {notes
              .filter((n) => !collection || n.shelf === collection)
              .map((n) => (
                <details key={n.id} style={{ overflowWrap: "anywhere" }}>
                  <summary>
                    {n.title} · {n.shelf ?? n.category} ·{" "}
                    {n.enabled ? "Approved" : "Private"}
                  </summary>
                  <Edit {...scope}>
                    <Fields key={JSON.stringify(n)} note={n} />
                  </Edit>
                </details>
              ))}
          </>
        )}
      </div>
    </details>
  );
}
