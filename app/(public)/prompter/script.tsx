"use client";
import { useState } from "react";
import { download } from "@/lib/render";
import Rehearse, { useLeaveWarning } from "../rehearse";

export default function Script() {
  const [text, setText] = useState("");
  const [saved, setSaved] = useState("");
  useLeaveWarning(!!text && text !== saved);
  return (
    <section aria-label="Script preparation" className="panel fields">
      <label>
        Your script
        <textarea
          value={text}
          rows={9}
          maxLength={12000}
          placeholder="Type or paste your opening line…"
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <div className="row">
        <span className="hint">{text.length} / 12,000 characters</span>
        <button
          className="secondary"
          disabled={!text.trim()}
          onClick={() => {
            download(
              new Blob([text], { type: "text/plain;charset=utf-8" }),
              "script.txt",
            );
            setSaved(text);
          }}
        >
          Save script
        </button>
      </div>
      <Rehearse text={text} />
    </section>
  );
}
