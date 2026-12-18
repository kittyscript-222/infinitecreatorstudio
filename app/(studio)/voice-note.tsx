"use client";
import { reportFailure } from "@/lib/failures";
import { useEffect, useRef, useState } from "react";
import { Mic, Square, X } from "lucide-react";

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: (e: { results: SpeechRecognitionResultList }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
}

export default function VoiceNote({
  value,
  apply,
  weekly = false,
  brief = false,
  campaign = false,
  disabled = false,
}: {
  value: string;
  apply: (text: string) => void;
  weekly?: boolean;
  brief?: boolean;
  campaign?: boolean;
  disabled?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const session = useRef<Recognition | null>(null);
  const [text, write] = useState(""),
    [live, show] = useState(""),
    [message, say] = useState("");
  const [state, stage] = useState<"idle" | "listening" | "stopping">("idle");
  const [lang, language] = useState("");
  const active = state !== "idle";
  const limit = campaign ? 12000 : weekly ? 50000 : 1800;
  const join = (a: string, b: string) =>
    [a.trim(), b.trim()].filter(Boolean).join("\n");
  function cancel() {
    const r = session.current;
    session.current = null;
    try {
      r?.abort();
    } catch (failure) {
      reportFailure("audio.record", failure);
    }
  }
  function dismiss() {
    // Stop capture synchronously. Native close events are queued and may
    // arrive after the user has already opened a new recording.
    cancel();
    dialog.current?.close();
  }
  useEffect(() => {
    function hide() {
      if (document.hidden && session.current) {
        cancel();
        stage("idle");
        show("");
        say(
          "Microphone stopped when you left the tab. Review the text before continuing.",
        );
      }
    }
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      cancel();
    };
  }, []);
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(
      () => {
        if (state === "listening") stop();
        else {
          cancel();
          stage("idle");
          show("");
          say("Microphone stopped. Review your transcript.");
        }
      },
      state === "listening" ? (campaign ? 300000 : 120000) : 4000,
    );
    return () => clearTimeout(timer);
  }, [state, campaign]);
  function stop() {
    if (!session.current) return;
    stage("stopping");
    session.current.stop();
  }
  function listen() {
    if (session.current) return;
    const w = window as Window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!C) {
      say(
        "This browser doesn’t support live dictation. Use your keyboard microphone in the transcript box or type instead.",
      );
      return;
    }
    try {
      const r = new C();
      session.current = r;
      r.lang = lang || navigator.language;
      r.continuous = true;
      r.interimResults = true;
      let received = false;
      r.onresult = (e) => {
        if (session.current !== r) return;
        const results = Array.from(e.results);
        const final = results
          .filter((x) => x.isFinal)
          .map((x) => x[0].transcript.trim())
          .join(" ");
        if (final) {
          received = true;
          write(join(text, final));
        }
        show(
          results
            .filter((x) => !x.isFinal)
            .map((x) => x[0].transcript)
            .join(" "),
        );
      };
      r.onerror = (e) => {
        if (session.current !== r) return;
        cancel();
        stage("idle");
        show("");
        say(
          ["not-allowed", "service-not-allowed"].includes(e.error)
            ? "Microphone access blocked. Allow access in browser settings or use your keyboard microphone."
            : e.error === "no-speech"
              ? "No speech detected. Try again."
              : "Dictation interrupted. Check your microphone and connection, or type below.",
        );
      };
      r.onend = () => {
        if (session.current !== r) return;
        session.current = null;
        stage("idle");
        show("");
        say(
          received
            ? "Review or add another point."
            : "No speech captured. Try again or type below.",
        );
      };
      say("");
      stage("listening");
      r.start();
    } catch (failure) {
      reportFailure("audio.record", failure);
      cancel();
      stage("idle");
      say(
        "Couldn’t start dictation. Use your keyboard microphone or type below.",
      );
    }
  }
  return (
    <>
      <button
        type="button"
        className="secondary justify-self-start"
        disabled={disabled}
        onClick={() => {
          write(value);
          show("");
          say("");
          stage("idle");
          dialog.current?.showModal();
        }}
      >
        <Mic size={17} />
        {brief
          ? "Speak"
          : weekly
            ? "Dictate weekly notes"
            : "Speak your carousel"}
      </button>
      <dialog
        className="studio-dialog voice-dialog"
        ref={dialog}
        aria-label="Voice notes"
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.stopPropagation();
          dismiss();
        }}
        onCancel={cancel}
        onClose={(event) => {
          if (event.currentTarget.open) return;
          cancel();
          stage("idle");
          write("");
          show("");
        }}
      >
        <div className="row">
          <span className="eyebrow blue">Voice notes</span>
          <button
            className="secondary small"
            aria-label="Discard voice edits"
            type="button"
            onClick={dismiss}
          >
            <X size={17} />
          </button>
        </div>
        <h2>
          {brief
            ? "Talk through your idea"
            : weekly
              ? "Talk through your week"
              : "Talk through your slides"}
        </h2>
        <p>Start with a hook. Pause between key points.</p>
        <p className="hint">
          Your browser may send audio to its speech service. Studio gets only
          text. Dictation stops after {campaign ? "five" : "two"} minutes or
          when you leave this tab.
        </p>
        <div className="fields">
          <label>
            Spoken language
            <select
              disabled={active}
              value={lang}
              onChange={(e) => language(e.target.value)}
            >
              <option value="">Browser default</option>
              {Object.entries({
                "en-US": "English (US)",
                "en-GB": "English (UK)",
                "es-PE": "Español",
                "pt-BR": "Português",
                "fr-FR": "Français",
                "de-DE": "Deutsch",
                "it-IT": "Italiano",
                "hi-IN": "हिन्दी",
                "ja-JP": "日本語",
                "zh-CN": "中文",
              }).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={state === "stopping"}
            onClick={active ? stop : listen}
          >
            {active ? (
              <>
                <Square size={15} />
                {state === "stopping" ? "Finishing…" : "Stop listening"}
              </>
            ) : (
              <>
                <Mic size={16} />
                Start dictation
              </>
            )}
          </button>
          <div role="status" className="hint">
            {active ? "Listening…" : message}
          </div>
          <label>
            Transcript
            <textarea
              readOnly={active}
              rows={4}
              placeholder="Your words will appear here. You can also type or use your keyboard microphone."
              value={live ? join(text, live) : text}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <div className="row">
            <span className="hint">
              {text.trim().length} / {limit}
              {text.trim().length > limit
                ? " · Shorten your transcript to continue."
                : ""}
            </span>
            <button
              type="button"
              disabled={
                active || text.trim().length < 2 || text.trim().length > limit
              }
              onClick={() => {
                apply(text.trim());
                dismiss();
              }}
            >
              {weekly ? "Use weekly notes" : "Use transcript"}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
