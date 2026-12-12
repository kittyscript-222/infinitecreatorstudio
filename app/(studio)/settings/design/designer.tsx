"use client";
import { useState } from "react";
import Link from "next/link";
import { designAction } from "../../actions";
import type { designs } from "@/lib/db/schema";
import { themes } from "@/lib/themes";
export default function Designer({
  current,
  id,
}: {
  current: typeof designs.$inferSelect | null;
  id: string;
}) {
  const [v, set] = useState(
    current
      ? {
          name: current.name,
          palette: current.palette as string[],
          fonts: String(current.fonts),
          systemText: current.systemText,
        }
      : themes[0],
  );
  const [msg, say] = useState(""),
    [ref, setRef] = useState("");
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
    <>
      <div className="tabs">
        {themes.map((a) => (
          <button
            key={a.name}
            className={a.name === v.name ? "" : "secondary"}
            onClick={() => {
              set(a);
              say("");
            }}
          >
            {a.name}
          </button>
        ))}
      </div>
      <div className="columns">
        <form
          className="panel fields"
          onSubmit={async (e) => {
            e.preventDefault();
            say("Saving…");
            try {
              await designAction(id, v);
              say("Saved for new drafts");
            } catch {
              say("Could not save. Try again.");
            }
          }}
        >
          <div className="pair">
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
                onChange={(e) => set({ ...v, fonts: e.target.value })}
              >
                <option>Sans</option>
                <option>Serif</option>
                <option>Mono</option>
              </select>
            </label>
          </div>
          <div className="flex gap-4">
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
            <span role="status">{msg}</span>
          </div>
        </form>
        <div>
          <div
            className="cover"
            style={{
              background: paper,
              color: ink,
              fontFamily:
                v.fonts === "Serif"
                  ? "Georgia, serif"
                  : v.fonts === "Mono"
                    ? "monospace"
                    : "inherit",
            }}
          >
            <span className="eyebrow" style={{ color: ink }}>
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
              One small change for a quieter Monday.
            </div>
            <small style={{ color: ink }}>01 / 07</small>
          </div>
          <Link href="/carousels" className="blue">
            Create a carousel →
          </Link>
        </div>
      </div>
    </>
  );
}
