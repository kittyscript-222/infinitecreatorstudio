"use client";
import { reportFailure } from "@/lib/failures";
import { useRef, useState, useCallback } from "react";
import { download } from "@/lib/render";
import { TabDraft } from "../tab-draft";
import css from "../tools.module.css";
import { openScript, readRehearsal } from "@/lib/prompter";
import Rehearse, { useLeaveWarning } from "../rehearse";

export default function Script() {
  const [timing, setTiming] = useState<{
    pace: number;
    ends?: number[];
    source?: string;
  }>({ pace: 140 });
  const [revision, reset] = useState(0);
  const [edited, mark] = useState(false);
  const [text, setText] = useState("");
  const encode = useCallback(
    () =>
      JSON.stringify({
        text,
        pace: timing.pace,
        ends: text === timing.source ? timing.ends : undefined,
      }),
    [text, timing],
  );
  const [saved, setSaved] = useState("");
  const [loading, wait] = useState(false);
  const [error, fail] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  useLeaveWarning(!!text && text !== saved);

  async function load(file: File) {
    wait(true);
    fail("");
    try {
      const result = await openScript(file);
      if (
        text &&
        text !== result &&
        !window.confirm(
          "Replace the current script and its timing? Cancel to keep your work.",
        )
      )
        return;
      if (text !== result) {
        setTiming({ pace: timing.pace });
        reset((n) => n + 1);
      }
      mark(true);
      setText(result);
      setSaved(result);
    } catch (failure) {
      reportFailure("script.read", failure);
      fail(
        "Choose a UTF-8 text file with 1 to 12,000 characters. Your writing is unchanged.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section
      aria-label="Script preparation"
      className={"panel fields " + css.tools}
    >
      <TabDraft
        name="script"
        dirty={edited}
        disabled={loading}
        encode={encode}
        restore={async (raw) => {
          const result = readRehearsal(raw);
          setText(result.text);
          setSaved("");
          setTiming({ ...result, source: result.text });
          reset((n) => n + 1);
          mark(true);
          fail("");
        }}
      />
      <label>
        Your script
        <textarea
          value={text}
          disabled={loading}
          rows={9}
          maxLength={12000}
          placeholder="Type or paste your opening line…"
          onPaste={(event) => {
            const area = event.currentTarget;
            const pasted = event.clipboardData
              .getData("text/plain")
              .replace(/\r\n?/g, "\n");
            if (
              text.length +
                pasted.length -
                (area.selectionEnd - area.selectionStart) >
              12000
            ) {
              event.preventDefault();
              fail(
                "That paste would exceed 12,000 characters. Paste a shorter section.",
              );
            }
          }}
          onChange={(event) => {
            fail("");
            mark(true);
            setText(event.target.value);
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="row">
        <span className="hint">{text.length} / 12,000 characters</span>
        <div className="actions-inline">
          <input
            hidden
            type="file"
            accept=".txt,text/plain"
            aria-label="Choose text file"
            ref={picker}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void load(file);
            }}
          />
          <button
            className="secondary"
            disabled={loading}
            onClick={() => picker.current?.click()}
          >
            Open script
          </button>
          <button
            className="secondary"
            disabled={loading || !text.trim()}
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
      </div>
      <Rehearse
        key={revision}
        text={text}
        initial={timing}
        onTiming={(pace, ends) => {
          mark(true);
          setTiming({ pace, ends, source: text });
        }}
      />
    </section>
  );
}
