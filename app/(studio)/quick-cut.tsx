"use client";
import { typefaces } from "@/lib/typefaces";
import { useState } from "react";
import type { Draft } from "@/lib/ai/model";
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
    fonts: "Sans",
    alignment: "center",
    palette: ["#ffffff", "#171c2c", "#3459df"],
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
      className="panel fields preview-pane quick-cut"
      aria-label="Quick cut"
    >
      <div className="row">
        <h2>Quick cut</h2>
        <label>
          Target length
          <select
            disabled={busy}
            value={draft.duration}
            onChange={(e) => setDraft({ ...draft, duration: +e.target.value })}
          >
            {[15, 30, 45, 60].map((n) => (
              <option key={n} value={n}>
                {n} seconds
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Typeface
        <select
          disabled={busy}
          value={draft.style.fonts}
          onChange={(e) => {
            const fonts = e.target.value as Draft["style"]["fonts"];
            setDraft((d) => ({ ...d, style: { ...d.style, fonts } }));
          }}
        >
          {typefaces.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <p>
        Drop one long video (1 minute to 2 hours) for multiple ranked Reel
        picks. Short takes stay in order. Multiple clips become a montage.
      </p>
      <label>
        Editing brief (optional)
        <input
          disabled={busy}
          maxLength={200}
          placeholder="Open on the finish line, then show the crowd"
          value={
            draft.caption.startsWith("Brief:") ? draft.caption.slice(6) : ""
          }
          onChange={(e) =>
            setDraft({ ...draft, caption: "Brief:" + e.target.value })
          }
        />
      </label>
      <p className="hint">
        {cloudScenes
          ? "Drop clips for a local rough cut. Choose Edit with Claude below the preview to match shots to your brief."
          : "The brief guides scene selection on browsers with image AI. Otherwise, the editor uses visual quality and variety. Rebuild after changing the brief."}
      </p>
      <RoughCut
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
      <p className="hint">
        {guest
          ? "Anyone using this browser profile can open the guest copy. Use Download backup instead on shared devices. Clearing browser storage deletes the guest copy."
          : account
            ? "This browser saves one quick cut for this profile. Choose All accounts in My studio to reopen a workspace cut."
            : "This browser saves one quick cut for All accounts. Select a profile in My studio to open its own cut."}
      </p>
    </section>
  );
}
