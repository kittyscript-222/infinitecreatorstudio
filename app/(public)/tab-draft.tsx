"use client";
import { useEffect, useState } from "react";
import { reportFailure } from "@/lib/failures";
import css from "./tools.module.css";

// The tab owns this copy. Never sync guest writing or images to a server.
export function TabDraft({
  name,
  encode,
  restore,
  dirty,
  disabled = false,
}: {
  name: "carousel" | "script";
  encode: () => string;
  restore: (value: string) => Promise<void>;
  dirty: boolean;
  disabled?: boolean;
}) {
  const key = "studio.tab.v1." + name;
  const [status, set] = useState<
    "loading" | "found" | "empty" | "saved" | "blocked" | "invalid" | "off"
  >("loading");
  const [busy, wait] = useState(false);
  useEffect(() => {
    try {
      set(sessionStorage.getItem(key) ? "found" : "empty");
    } catch {
      set("blocked");
    }
  }, [key]);

  const enabled = status === "empty" || status === "saved";
  useEffect(() => {
    if (!enabled || !dirty) return;
    let pending = true;
    function flush() {
      if (!pending) return;
      pending = false;
      try {
        sessionStorage.setItem(key, encode());
        set("saved");
      } catch (error) {
        reportFailure("draft.recovery", error);
        set("blocked");
      }
    }
    function hide() {
      if (document.hidden) flush();
    }
    const timer = setTimeout(flush, 350);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [dirty, enabled, encode, key]);
  function discard() {
    try {
      sessionStorage.removeItem(key);
      set("off");
    } catch {
      set("blocked");
    }
  }
  if (status === "loading") return null;
  const found = status === "found" || status === "invalid";
  return (
    <div className={css.recovery}>
      <span role="status">
        {busy
          ? "Restoring…"
          : status === "found"
            ? "An earlier draft is available in this tab."
            : status === "invalid"
              ? "Couldn’t restore this draft. Your current work is unchanged."
              : status === "blocked"
                ? "Recovery unavailable. Download a copy before leaving."
                : status === "off"
                  ? "Tab recovery is off."
                  : status === "saved"
                    ? "Draft saved in this tab."
                    : "Drafts stay in this tab. Download a copy to keep it."}
      </span>
      <div>
        {found && (
          <button
            type="button"
            disabled={busy || disabled}
            onClick={async () => {
              if (
                dirty &&
                !window.confirm(
                  "Replace your current edits with the earlier draft?",
                )
              )
                return;
              wait(true);
              try {
                const value = sessionStorage.getItem(key);
                if (!value) throw Error();
                await restore(value);
                set("saved");
              } catch (error) {
                reportFailure("draft.recovery", error);
                set("invalid");
              } finally {
                wait(false);
              }
            }}
          >
            Restore draft
          </button>
        )}
        {status === "off" ? (
          <button
            type="button"
            className="secondary"
            disabled={disabled}
            onClick={() => set("empty")}
          >
            Enable recovery
          </button>
        ) : (
          <button
            type="button"
            className="secondary"
            disabled={busy || disabled}
            onClick={() => {
              if (
                status === "empty" ||
                window.confirm(
                  "Delete the recovery copy and turn off autosave for this page? The open editor stays unchanged.",
                )
              )
                discard();
            }}
          >
            {found
              ? "Discard draft"
              : status === "empty"
                ? "Turn off"
                : "Clear recovery"}
          </button>
        )}
      </div>
    </div>
  );
}
