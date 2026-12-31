"use client";
import { previewStyle } from "@/lib/typefaces";
import { reportFailure } from "@/lib/failures";
import { useState } from "react";
import Link from "next/link";
import { designAction, saveKit } from "../../actions";
import { templates, contrast, type Design } from "@/lib/design";
import { costs } from "@/lib/credits";
import { vary } from "./generate";
import { Sparkles, Check } from "lucide-react";
import styles from "./design.module.css";

const font = (name: Design["fonts"]) =>
  previewStyle(name) ??
  (
    {
      Serif: { fontFamily: "Georgia, serif" },
      Sans: { fontFamily: "inherit" },
      Mono: { fontFamily: "monospace" },
    } as Record<string, { fontFamily: string }>
  )[name];
const samples = [
  "Clear space.",
  "The art of slow.",
  "Issue 01",
  "After hours.",
  "Wild roots.",
  "Run the test",
  "Dear you,",
  "Go further.",
  "Try this.",
  "Last light.",
];
const examples = [
  "Make it warmer with cream paper and terracotta accents.",
  "Use a dark background, mint accents and crisp mono type.",
  "Give it a luxury magazine feel with a serif headline.",
];

export default function Designer({
  current,
  account,
  initialRevision,
  reader,
  voice,
  fallback,
  customized,
  id,
  ai,
  recent,
}: {
  account?: string;
  initialRevision: number;
  reader: string;
  voice: string;
  fallback: Design;
  customized: boolean;
  current: Design | null;
  id: string;
  ai: boolean;
  recent: Design[];
}) {
  const [rev, revision] = useState(initialRevision),
    [audience, setAudience] = useState(reader),
    [tone, setTone] = useState(voice),
    [custom, setCustom] = useState(customized);
  const [v, update] = useState(current ?? templates[0]);
  const [msg, say] = useState(""),
    [ref, setRef] = useState(""),
    [prompt, write] = useState("");
  const [busy, work] = useState<"save" | "generate" | null>(null);
  const [previous, remember] = useState<Design | null>(null);
  const [retry, request] = useState("");
  function set(next: Design) {
    update(next);
    say("");
    request("");
  }
  function choose(next: Design) {
    remember(v);
    set(next);
  }
  async function generate() {
    if (!prompt.trim() || busy) return;
    const key = retry || crypto.randomUUID();
    request(key);
    work("generate");
    say("Creating your variation…");
    try {
      const r = await vary(id, key, v, prompt);
      if ("error" in r) {
        say(r.error);
        if (!r.pending) request("");
        return;
      }
      choose(r.design);
      write("");
      say(
        "Variation added to recent designs. Save to use it for future drafts.",
      );
    } catch (failure) {
      reportFailure("design.apply", failure);
      say(
        "Couldn’t confirm the result. Retry the same prompt to check this request.",
      );
    } finally {
      work(null);
    }
  }
  function reference(file: File) {
    if (file.size > 5000000) {
      say("Use an image under 5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setRef(String(reader.result));
    reader.readAsDataURL(file);
  }
  const [paper, ink, accent] = v.palette;
  return (
    <fieldset className={styles.editor} disabled={!!busy}>
      <div className={styles.toolbar}>
        <span className="eyebrow">Templates · {templates.length}</span>
        {recent.length > 0 && (
          <select
            aria-label="Recent workspace designs"
            value=""
            onChange={(e) => choose(recent[Number(e.target.value)])}
          >
            <option value="" disabled>
              Recent workspace designs
            </option>
            {recent.map((d, i) => (
              <option key={i} value={i}>
                {i + 1} · {d.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className={styles.gallery}>
        {templates.map((a, i) => (
          <button
            type="button"
            key={a.name}
            aria-label={a.name}
            aria-pressed={JSON.stringify(a) === JSON.stringify(v)}
            onClick={() => choose(a)}
          >
            <span
              className={styles.sample}
              style={{
                background: a.palette[0],
                color: a.palette[1],
                ...font(a.fonts),
              }}
            >
              <i style={{ background: a.palette[2] }} />
              {samples[i]}
            </span>
            <span className={styles.name}>
              {a.name}
              <Check size={15} />
            </span>
          </button>
        ))}
      </div>
      <div className={styles.prompt}>
        <label>
          Describe your changes
          <textarea
            rows={2}
            maxLength={800}
            placeholder={
              "Try “Keep the font, switch to deep navy and gold, and make the writing more playful.”"
            }
            value={prompt}
            onChange={(e) => {
              write(e.target.value);
              request("");
              say("");
            }}
          />
        </label>
        <div className={styles.examples}>
          {examples.map((text, i) => (
            <button
              className="secondary"
              type="button"
              key={text}
              onClick={() => {
                write(text);
                request("");
                say("");
              }}
            >
              {["Warm neutrals", "Dark mode", "Magazine style"][i]}
            </button>
          ))}
        </div>
        <p className="hint">
          {ai
            ? "Claude receives the current design and prompt. Variations are shared in recent workspace designs."
            : "Claude is unavailable. Templates and manual edits are free."}
        </p>
        <div className={styles.controls}>
          <button
            type="button"
            disabled={!ai || !prompt.trim()}
            onClick={generate}
          >
            <Sparkles size={16} />
            {busy === "generate"
              ? "Generating…"
              : retry
                ? "Retry request"
                : "Generate variation · " + costs.design + " credit"}
          </button>
          {previous && (
            <button
              type="button"
              className="secondary"
              onClick={() => choose(previous)}
            >
              Swap with previous
            </button>
          )}
          {current && (
            <button
              type="button"
              className="secondary"
              onClick={() => choose(current)}
            >
              Reset to saved
            </button>
          )}
        </div>
        <div role="status" className="blue">
          {msg !== "Saved for new drafts" && msg}
        </div>
      </div>
      <div className={styles.columns}>
        <form
          className="panel fields"
          onSubmit={async (e) => {
            e.preventDefault();
            work("save");
            say("Saving…");
            try {
              if (account) {
                const clear =
                  (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                    "name",
                  ) === "resetKit";
                const next = await saveKit(
                  id,
                  account,
                  rev,
                  clear ? null : { reader: audience, voice: tone, design: v },
                );
                if (!next) {
                  say(
                    "Could not save. This kit changed elsewhere. Reload before trying again.",
                  );
                  return;
                }
                revision(next);
                setCustom(!clear);
                if (clear) {
                  setAudience("");
                  setTone("");
                  update(fallback);
                }
              } else await designAction(id, v);
              say("Saved for new drafts");
            } catch (failure) {
              reportFailure("design.save", failure);
              say("Could not save. Try again.");
            } finally {
              work(null);
            }
          }}
        >
          {account && (
            <div className="inset fields">
              <strong>Account preferences</strong>
              <p className="hint">
                Leave blank to inherit the workspace reader and voice. These
                overrides apply to new drafts. Other profile answers stay
                shared.
              </p>
              <label>
                Who reads this account?
                <input
                  maxLength={240}
                  value={audience}
                  onChange={(e) => {
                    say("");
                    setAudience(e.target.value);
                  }}
                  placeholder="First-time founders with a small team"
                />
              </label>
              <label>
                Voice for Claude
                <textarea
                  rows={3}
                  maxLength={800}
                  value={tone}
                  onChange={(e) => {
                    say("");
                    setTone(e.target.value);
                  }}
                  placeholder="Use short sentences, concrete examples and a little dry humor."
                />
              </label>
            </div>
          )}
          <div className={styles.fields}>
            <label>
              Style name
              <input
                required
                maxLength={80}
                value={v.name}
                onChange={(e) => set({ ...v, name: e.target.value })}
              />
            </label>
            <label>
              Headline font
              <select
                value={v.fonts}
                onChange={(e) =>
                  set({ ...v, fonts: e.target.value as Design["fonts"] })
                }
              >
                {["Sans", "Serif", "Mono"].map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          </div>
          <div className={styles.colors}>
            {v.palette.map((f, i) => (
              <label className="flex-1" key={i}>
                {["Paper", "Ink", "Accent"][i]}
                <input
                  type="color"
                  value={f}
                  onChange={(e) =>
                    set({
                      ...v,
                      palette: v.palette.map((c, j) =>
                        j === i ? e.target.value : c,
                      ),
                    })
                  }
                />
              </label>
            ))}
          </div>
          <label>
            Layout, tone and constraints
            <textarea
              required
              rows={5}
              maxLength={6000}
              value={v.systemText}
              onChange={(e) => set({ ...v, systemText: e.target.value })}
            />
          </label>
          <label>
            Reference screenshot · local preview
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                if (e.target.files?.[0]) reference(e.target.files[0]);
              }}
            />
          </label>
          {ref && (
            <div
              role="img"
              aria-label="Your reference"
              style={{
                height: 220,
                background: "center / contain no-repeat url(" + ref + ")",
              }}
            />
          )}
          <div className="row">
            <button disabled={msg === "Saving…"}>Save design</button>
            {account && custom && (
              <button
                type="submit"
                className="secondary"
                name="resetKit"
                disabled={!!busy}
                onClick={(e) => {
                  if (
                    !confirm(
                      "Clear this account’s design, reader and voice overrides?",
                    )
                  )
                    e.preventDefault();
                }}
              >
                Use workspace defaults
              </button>
            )}
            <span role="status">
              {msg === "Saved for new drafts" ||
              msg.startsWith("Could not save")
                ? msg
                : ""}
            </span>
          </div>
        </form>
        <div>
          <div
            className="cover"
            style={{
              background: paper,
              color: ink,
              ...font(v.fonts),
            }}
          >
            <span
              className="eyebrow"
              style={{ color: ink, ...previewStyle(v.fonts, 2) }}
            >
              Field notes · 01
            </span>
            <div>
              <div
                style={{
                  background: accent,
                  width: 54,
                  height: 4,
                  marginBottom: 16,
                }}
              />
              One small change{" "}
              <span style={previewStyle(v.fonts, 1)}>
                for a quieter Monday.
              </span>
            </div>
            <small style={{ color: ink, ...previewStyle(v.fonts, 2) }}>
              01 / 07
            </small>
          </div>
          <p className="hint">
            Text contrast {contrast(v.palette).toFixed(1)} to 1 ·{" "}
            {contrast(v.palette) >= 4.5
              ? "Good contrast"
              : "Try a lighter paper or darker ink"}
          </p>
          <Link href="/carousels" className="blue">
            Create a carousel →
          </Link>
        </div>
      </div>
    </fieldset>
  );
}
