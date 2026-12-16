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
import OpeningCheck from "../opening-check";
import { openingReview } from "@/lib/radar";
const icons = { Instagram: Camera, TikTok: Music2, YouTube: Play };

export default function Feed({
  share,
  sharedNames,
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
  share?: (id: string, name: string, revision: number) => Promise<boolean>;
  sharedNames: string[];
  rows: {
    group: string | null;
    revision: number;
    id: string;
    data: Draft;
    sequence: number;
  }[];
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
  const key = storage + ":collections";
  const [groups, assign] = useState<Record<string, string>>({});
  const [filter, choose] = useState("");
  const [notice, say] = useState("");
  function readGroups(storageKey: string): Record<string, string> {
    const raw = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      throw new Error("Invalid collections");
    return Object.fromEntries(
      Object.entries(raw).filter(
        ([id, v]) =>
          /^[a-f0-9-]{36}$/i.test(id) &&
          typeof v === "string" &&
          v.length <= 48 &&
          v.trim(),
      ),
    ) as Record<string, string>;
  }
  useEffect(() => {
    try {
      assign(readGroups(key));
    } catch (e) {
      reportFailure("ideas.read", e);
      say("Couldn’t read collections on this device.");
    }
  }, [key]);
  function change(id?: string, value?: string) {
    try {
      const next: Record<string, string> = id ? readGroups(key) : {};
      if (id) {
        if (value?.trim()) next[id] = value.trim();
        else delete next[id];
        localStorage.setItem(key, JSON.stringify(next));
      } else localStorage.removeItem(key);
      assign(next);
      say(id ? "Collection updated." : "Collections cleared.");
      if (!Object.values(next).includes(filter)) choose("");
    } catch (e) {
      reportFailure("ideas.read", e);
      say("Couldn’t update collections. Check storage access.");
    }
  }
  const names = Array.from(new Set(Object.values(groups))).sort();
  const count = rows.filter((r) => hidden.includes(r.id)).length;
  return (
    <>
      <details className="panel mb-4" open={filter ? true : undefined}>
        <summary>Collections{filter ? " · " + filter : ""}</summary>
        <p className="hint">
          Organise ideas on this device. Collections filter the current page
          only. Open an idea’s collection settings to add it.
        </p>
        <div className="actions-inline">
          <button
            type="button"
            className="secondary small"
            aria-pressed={!filter}
            onClick={() => choose("")}
          >
            All collections
          </button>
          {names.map((n) => (
            <button
              type="button"
              className="secondary small"
              key={n}
              aria-pressed={filter === n}
              onClick={() => choose(n)}
            >
              {n}
            </button>
          ))}
          {names.length > 0 && (
            <button
              type="button"
              className="secondary small"
              onClick={() => {
                if (
                  confirm(
                    "Clear collection labels for this account on this device? Saved ideas will stay in the bank.",
                  )
                )
                  change();
              }}
            >
              Clear collections
            </button>
          )}
        </div>
      </details>
      {filter && (
        <p className="hint">
          Showing {filter} on this page.{" "}
          <button
            type="button"
            className="secondary small"
            onClick={() => choose("")}
          >
            Reset collection
          </button>
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <datalist id="shared-labels">
        {sharedNames.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <datalist id="idea-collections">
        {names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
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
          .filter(
            (r) =>
              (!filter || groups[r.id] === filter) &&
              (viewHidden || !hidden.includes(r.id)),
          )
          .map(({ id, data: d, sequence, group, revision }) => {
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
                    title="Selected opening · Hook Lab writing checklist"
                    aria-label="Hook score"
                  >
                    {openingReview(hook).score}/10
                  </span>
                </div>
                <h2>“{hook}”</h2>
                <OpeningCheck
                  options={options}
                  chosen={index + 1}
                  pick={(n) => select((prev) => ({ ...prev, [id]: n - 1 }))}
                />
                <h3>{d.topic}</h3>
                <details>
                  <summary>Collection · {groups[id] || "Add"}</summary>
                  <small>Private on this device</small>
                  <form
                    className="fields"
                    onSubmit={(e) => {
                      e.preventDefault();
                      change(
                        id,
                        String(
                          new FormData(e.currentTarget).get("group") ?? "",
                        ),
                      );
                    }}
                  >
                    <label>
                      Collection name
                      <input
                        key={groups[id] ?? ""}
                        name="group"
                        maxLength={48}
                        list="idea-collections"
                        defaultValue={groups[id]}
                        placeholder="Spring launch"
                      />
                    </label>
                    <button className="secondary small">Save collection</button>
                    {groups[id] && (
                      <button
                        type="button"
                        className="secondary small"
                        onClick={() => change(id)}
                      >
                        Remove from collection
                      </button>
                    )}
                  </form>
                </details>
                <p>{d.caption}</p>
                {share && (
                  <details>
                    <summary>Shared collection · {group || "Assign"}</summary>
                    <form
                      className="fields"
                      key={revision}
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (busy) return;
                        const name = String(
                          new FormData(e.currentTarget).get("shared") ?? "",
                        ).trim();
                        wait(id);
                        say("");
                        try {
                          say(
                            (await share(id, name, revision))
                              ? "Shared collection saved."
                              : "The idea or collection changed. Reload before retrying.",
                          );
                        } catch (error) {
                          reportFailure("ideas.read", error);
                          say(
                            "Couldn’t confirm this change. Reload to check the collection.",
                          );
                        } finally {
                          wait("");
                        }
                      }}
                    >
                      <label>
                        Label for managers
                        <input
                          list="shared-labels"
                          name="shared"
                          maxLength={48}
                          defaultValue={group || ""}
                        />
                      </label>
                      <small>
                        Save a blank label to remove it. This applies across
                        devices.
                      </small>
                      <button className="secondary small" disabled={!!busy}>
                        Save shared label
                      </button>
                    </form>
                  </details>
                )}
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
