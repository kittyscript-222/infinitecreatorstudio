"use client";
import { reportFailure } from "@/lib/failures";
import { useState, useRef, useEffect } from "react";
import type { Profile, Key } from "@/lib/brand";
import {
  groups,
  prompts,
  completion,
  responses,
  importCaptions,
} from "@/lib/brand";
import { saveBrand } from "../actions";
import { Mic, Check, ArrowRight } from "lucide-react";
import Link from "next/link";
type Recognition = {
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: (e: { results: { 0: { 0: { transcript: string } } } }) => void;
  onend: () => void;
  onerror: () => void;
};
export default function Trainer({
  profile,
  children,
}: {
  profile: Profile;
  children?: React.ReactNode;
}) {
  const [form, setForm] = useState(() => ({
    answers: responses(profile),
    aboutEnabled: profile.aboutEnabled ?? false,
    learnEdits: profile.learnEdits,
  }));
  const a = form.answers;
  const missing = prompts.findIndex(([k]) => !a[k].trim());
  const [step, setStep] = useState(missing < 0 ? 0 : missing),
    [all, setAll] = useState(false);
  const [status, setStatus] = useState("Saved"),
    [note, message] = useState(""),
    [retry, setRetry] = useState(0);
  const rev = useRef(profile.revision),
    stored = useRef(form),
    busy = useRef(false),
    conflict = useRef(false);
  const [recording, record] = useState<Key | null>(null),
    mic = useRef<Recognition | null>(null);
  useEffect(() => () => mic.current?.abort(), []);
  useEffect(() => {
    if (stored.current === form || conflict.current) return;
    setStatus("Saving…");
    const warn = (e: BeforeUnloadEvent) => {
      if (stored.current !== form) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", warn);
    let cancelled = false;
    const write = async () => {
      if (busy.current || cancelled || conflict.current) return;
      busy.current = true;
      try {
        const next = await saveBrand(profile.workspaceId, {
          ...form,
          revision: rev.current,
        });
        if (next === null) {
          conflict.current = true;
          setStatus(
            "Another editor saved changes. Copy your answers before reloading.",
          );
          return;
        }
        stored.current = form;
        rev.current = next;
        if (!cancelled) setStatus("Saved");
      } catch (failure) {
        reportFailure("onboarding.save", failure);
        if (!cancelled) setStatus("Save failed");
      } finally {
        busy.current = false;
        if (cancelled) setRetry((n) => n + 1);
      }
    };
    const timer = setTimeout(write, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener("beforeunload", warn);
    };
  }, [form, retry, profile.workspaceId]);
  function change(key: Key, value: string, append = false) {
    setForm((f) => ({
      ...f,
      answers: {
        ...f.answers,
        [key]: ((append ? f.answers[key] + " " : "") + value).slice(
          0,
          key === "voiceSamples" ? 12000 : 2000,
        ),
      },
    }));
  }
  function speak(key: Key) {
    if (mic.current) {
      mic.current.stop();
      return;
    }
    const w = window as Window & {
      webkitSpeechRecognition?: new () => Recognition;
      SpeechRecognition?: new () => Recognition;
    };
    const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!C) {
      message(
        "Dictation is unavailable in this browser. Use your keyboard microphone or type.",
      );
      return;
    }
    const r = new C();
    r.lang = "en-US";
    mic.current = r;
    r.onresult = (e) => change(key, e.results[0][0].transcript, true);
    r.onend = () => {
      record(null);
      mic.current = null;
    };
    r.onerror = () =>
      message("Could not transcribe. Check microphone access or type instead.");
    try {
      r.start();
      record(key);
      message("Listening… Pause when you finish speaking.");
    } catch (failure) {
      reportFailure("onboarding.mic", failure);
      mic.current = null;
      message("Microphone unavailable.");
    }
  }
  const next = prompts.findIndex(([k], i) => i > step && !a[k].trim());
  const group = groups.find(([, from, to]) => step >= from && step < to)!;
  const done = completion(a);
  return (
    <div className="trainer">
      <div className="eyebrow">Setup</div>
      <div className="row">
        <h1>Train your voice</h1>
        <div className="actions-inline">
          <span role="status">{status}</span>
          {status === "Save failed" && (
            <button onClick={() => setRetry((n) => n + 1)}>Retry save</button>
          )}
          <button className="secondary" onClick={() => setAll(!all)}>
            {all ? "Guided interview" : "All questions"}
          </button>
        </div>
      </div>
      <p>
        Teach the studio who you help, what you offer and how you sound. Speak
        or type, skip any question and come back anytime.
      </p>
      {children}
      <div className="row">
        <progress max="100" value={done} />
        <span className="eyebrow">{done}% complete</span>
      </div>
      <div className="tabs">
        {groups.map(([title, from, to]) => (
          <button
            className={!all && group[0] === title ? "" : "secondary"}
            key={title}
            onClick={() => {
              setStep(from);
              setAll(false);
            }}
          >
            {prompts.slice(from, to).every(([k]) => a[k].trim()) && (
              <Check size={14} />
            )}
            {title}
          </button>
        ))}
      </div>
      <p className="hint">
        Dictation may send audio to your browser’s speech service. Only the
        transcript is saved here.
      </p>
      {note && (
        <p role="status">
          {recording || !note.startsWith("Listening") ? note : ""}
        </p>
      )}
      {prompts.map(([key, title, help], i) =>
        all || step === i ? (
          <section key={key} className="panel question">
            <div className="row">
              <div className="eyebrow blue">
                Question {i + 1} / {prompts.length}
              </div>
              {key !== "audienceStage" && (
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => speak(key)}
                >
                  <Mic size={16} />
                  {recording === key ? "Stop" : "Speak"}
                </button>
              )}
            </div>
            <label htmlFor={key}>{title}</label>
            <p>
              {key === "audiencePain" && a.audienceName
                ? "Think about " + a.audienceName + ". "
                : ""}
              {key === "audienceHandling" && a.audienceObjections
                ? "They said “" + a.audienceObjections + "”. "
                : ""}
              {help}
            </p>
            {key === "audienceStage" ? (
              <select
                id={key}
                value={a[key]}
                onChange={(e) => change(key, e.target.value)}
              >
                <option value="">Choose a stage</option>
                {["unaware", "problem_aware", "solution_aware", "ready"].map(
                  (v, j) => (
                    <option key={v} value={v}>
                      {
                        [
                          "No idea yet",
                          "Feels it, no name",
                          "Knows options exist",
                          "Comparing, ready to buy",
                        ][j]
                      }
                    </option>
                  ),
                )}
              </select>
            ) : (
              <textarea
                id={key}
                rows={key === "voiceSamples" ? 8 : 4}
                value={a[key]}
                onChange={(e) => change(key, e.target.value)}
                placeholder="In your own words…"
              />
            )}
            {key === "voiceSamples" && (
              <>
                <label>
                  Import your own captions (.txt or posts JSON, up to 2 MB)
                  <input
                    type="file"
                    accept=".txt,.json"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        if (file.size > 2000000) throw Error();
                        change(
                          key,
                          importCaptions(
                            await file.text(),
                            file.name.toLowerCase().endsWith(".json"),
                          ),
                          true,
                        );
                        message(
                          "Imported up to 12,000 characters. Review your sample below.",
                        );
                      } catch (failure) {
                        reportFailure("onboarding.train", failure);
                        message(
                          "Choose a text file or a JSON array of posts with captions.",
                        );
                      }
                    }}
                  />
                </label>
                <p>{a.voiceSamples.length} / 12,000 characters</p>
              </>
            )}
            {key === "voiceSummary" && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={form.learnEdits}
                  onChange={(e) =>
                    setForm({ ...form, learnEdits: e.target.checked })
                  }
                />
                Use accepted edits as examples and adapt new AI drafts to recent
                post performance. Only the suggested writing technique is shared
                from Analytics.
              </label>
            )}
            {key === "aboutBody" && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={form.aboutEnabled}
                  onChange={(e) =>
                    setForm({ ...form, aboutEnabled: e.target.checked })
                  }
                />
                Include an about slide on carousels
              </label>
            )}
            {!all && (
              <div className="row mt-5">
                <button
                  disabled={!i}
                  className="secondary"
                  onClick={() => setStep(i - 1)}
                >
                  Back
                </button>
                {i < 21 && (
                  <button onClick={() => setStep(next < 0 ? i + 1 : next)}>
                    {a[key].trim() ? "Continue" : "Skip"}
                    <ArrowRight size={16} />
                  </button>
                )}
              </div>
            )}
          </section>
        ) : null,
      )}
      <div className="tabs">
        {stored.current === form && status === "Saved" ? (
          <>
            <Link className="button secondary" href="/offers">
              Set up offers
            </Link>
            <Link className="button secondary" href="/settings/design">
              Design system
            </Link>
            <Link className="button" href="/ideas?compose=1">
              Create first idea <ArrowRight size={17} />
            </Link>
          </>
        ) : (
          <span>Wait for your answers to save before leaving.</span>
        )}
      </div>
    </div>
  );
}
