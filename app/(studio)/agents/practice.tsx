"use client";
import { useState } from "react";
export default function Practice({ examples }: { examples: string[] }) {
  const [body, set] = useState("");
  return (
    <>
      <label>
        Practice scenario
        <select
          value=""
          onChange={(e) => {
            if (
              e.target.value &&
              (!body || confirm("Replace the practice message?"))
            )
              set(e.target.value);
          }}
        >
          <option value="">Choose an example or write your own</option>
          {[
            "Can you explain what’s included and how much it costs?",
            "I’ve tried something similar. How is this different?",
            "Is there a time commitment?",
            "I’d like to speak to a person.",
            "Please stop messaging me.",
            ...examples,
          ].map((text, i) => (
            <option key={i} value={text}>
              {text}
            </option>
          ))}
        </select>
      </label>
      <label>
        Incoming message
        <textarea
          name="body"
          rows={3}
          maxLength={2000}
          required
          value={body}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <p className="hint">
        Starts a practice thread in this studio. Replies stay here.
      </p>
    </>
  );
}
