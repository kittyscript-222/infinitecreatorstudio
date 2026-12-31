"use client";
import { ScrollText } from "lucide-react";
import { useState } from "react";
import type { Draft } from "@/lib/ai/model";
import css from "./art-controls.module.css";
import RoughCut from "./rough-cut";

// Timing labels are local only. They are never burned into the video.
const initial: Draft = {
  kind: "reel",
  source: "Quick cut",
  topic: "Quick cut",
  reader: "",
  intent: "Grow",
  platform: "Instagram",
  mode: "Story",
  links: [],
  lines: ["Opening", "Setup", "Main", "Detail", "Close"],
  caption: "Quick cut",
  angle: "Quick cut",
  variants: ["Opening", "Main", "Close"],
  duration: 15,
  style: {
    fonts: "Barlow 700",
    alignment: "center",
    palette: ["#fffaf1", "#382a1c", "#ffe6b6"],
    size: 76,
  },
};

export default function QuickCut({
  account,
  workspace,
  userId,
  cloudScenes,
  transcription,
  guest = false,
}: {
  account?: string;
  workspace: string;
  userId: string;
  cloudScenes: boolean;
  transcription: boolean;
  guest?: boolean;
}) {
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <section
      id="quick-cut"
      className={css.root + " fields preview-pane quick-cut"}
      aria-label="Quick cut"
    >
      <div className={css.heading}>
        {guest ? <h1>Reel Studio</h1> : <h2>Quick cut</h2>}
        {guest ? (
          <nav className={css.links}>
            <a href="/planner" target="_blank" rel="noreferrer">
              Plan a shoot
            </a>
            <a href="/reels#script" target="_blank" rel="noreferrer">
              <ScrollText size={18} />
              Reel scripts
            </a>
          </nav>
        ) : (
          <span>Private on this device</span>
        )}
      </div>{" "}
      <RoughCut
        setup={
          <div className={css.setup}>
            <div className={css.setupRow}>
              {" "}
              <label>
                Timed cut length
                <select
                  disabled={busy}
                  value={draft.duration}
                  onChange={(e) =>
                    setDraft({ ...draft, duration: +e.target.value })
                  }
                >
                  {[15, 30, 45, 60].map((n) => (
                    <option key={n} value={n}>
                      {n} seconds
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Editing brief (optional)
                <input
                  disabled={busy}
                  maxLength={200}
                  placeholder="Open on the finish line, then show the crowd"
                  value={
                    draft.caption.startsWith("Brief:")
                      ? draft.caption.slice(6)
                      : ""
                  }
                  onChange={(e) =>
                    setDraft({ ...draft, caption: "Brief:" + e.target.value })
                  }
                />
              </label>
            </div>
            <p className="hint">
              New uploads keep the full recording. Choose Build timed cut to use
              this length.{" "}
              {cloudScenes
                ? "Choose Edit with Claude below the preview to match shots to your brief."
                : "The brief guides scene selection on browsers with image AI. Otherwise, the editor uses visual quality and variety. Rebuild after changing the brief."}
            </p>
          </div>
        }
        account={account}
        key={workspace + userId}
        draft={draft}
        restoreDraft={setDraft}
        draftDirty={false}
        userId={userId}
        workspace={workspace}
        reelId="quick"
        cloudScenes={cloudScenes}
        transcription={transcription}
        onBusy={setBusy}
        disabled={false}
        quick
      />
      <small className={css.note}>
        {guest
          ? "Device saves are visible to anyone using this browser profile. Use Download backup on shared devices."
          : account
            ? "One saved cut per profile on this device."
            : "One saved cut for All accounts on this device."}
      </small>
    </section>
  );
}
