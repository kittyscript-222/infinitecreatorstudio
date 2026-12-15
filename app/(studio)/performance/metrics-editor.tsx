"use client";
import { reportFailure } from "@/lib/failures";

import { useState, useRef, useTransition, type FormEvent } from "react";
import { ArrowRight, Check, PencilLine, X } from "lucide-react";
import {
  fields,
  hasValue,
  measurements,
  engagement,
  reactions,
  type Counts,
  type EditRequest,
} from "@/lib/measurements";
import { saveMetrics } from "./actions";
import css from "./measurements.module.css";

type Target =
  | { type: "edit"; id: string; revision: number }
  | { type: "complete"; connection: string; external: string; format?: string };
type Props = {
  workspace: string;
  account: string;
  title: string;
  target: Target;
  initial: Partial<Counts>;
};

export default function MetricsEditor(props: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [show, setShow] = useState(false);
  const [saved, setSaved] = useState(false);
  const complete = props.target.type === "complete";
  return (
    <>
      <button
        type="button"
        className={complete ? "small" : "secondary small"}
        onClick={() => {
          setSaved(false);
          setShow(true);
          ref.current?.showModal();
        }}
      >
        {saved ? <Check size={15} /> : <PencilLine size={15} />}
        {complete ? "Complete metrics" : "Update metrics"}
      </button>
      <dialog
        className={"studio-dialog " + css.dialog}
        ref={ref}
        aria-label="Post metrics"
        onClose={() => setShow(false)}
      >
        {show && (
          <Form
            {...props}
            close={(success = false) => {
              ref.current?.close();
              setSaved(success);
            }}
          />
        )}
      </dialog>
    </>
  );
}

function Form({
  workspace,
  account,
  title,
  target,
  initial,
  close,
}: Props & { close: (success?: boolean) => void }) {
  const locked = target.type === "complete";
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      fields.map((k) => [k, hasValue(initial, k) ? String(initial[k]) : ""]),
    ),
  );
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const [format, choose] = useState(locked ? (target.format ?? "") : "");
  const parsed = measurements.safeParse(
    Object.fromEntries(
      fields.map((k) => [k, values[k].trim() ? Number(values[k]) : undefined]),
    ),
  );
  const unchanged =
    !locked && fields.every((k) => Number(values[k]) === initial[k]);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !parsed.success || unchanged) return;
    const request: EditRequest =
      target.type === "edit"
        ? { ...target, counts: parsed.data }
        : {
            ...target,
            format: format as Extract<
              EditRequest,
              { type: "complete" }
            >["format"],
            counts: parsed.data,
          };
    start(async () => {
      try {
        const message = await saveMetrics(workspace, account, request);
        if (message) setError(message);
        else close(true);
      } catch (failure) {
        reportFailure("analytics.edit", failure);
        setError(
          "Couldn’t confirm your changes. Reload to check the latest results.",
        );
      }
    });
  }
  return (
    <form onSubmit={submit}>
      <div className="row">
        <span className="eyebrow blue">
          {locked ? "Instagram" : "Analytics"}
        </span>
        <button
          type="button"
          className="secondary small"
          aria-label="Close metrics"
          onClick={() => close()}
        >
          <X size={16} />
        </button>
      </div>
      <h2>{locked ? "Complete metrics" : "Update metrics"}</h2>
      <strong>{title}</strong>
      <p className="hint">
        {locked
          ? "Fill the gaps from Instagram’s View insights screen. A full sync will replace these numbers automatically."
          : "Use the latest lifetime counts. Previous measurements stay in the post’s history."}
      </p>
      <div className={css.inputs}>
        {locked && !target.format && (
          <label>
            Post format
            <select
              required
              value={format}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">Select format</option>
              {["Carousel", "Reel", "Photo", "Video"].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
        )}
        {fields.map((k) => {
          const readOnly = locked && hasValue(initial, k);
          return (
            <label key={k}>
              {k[0].toUpperCase() + k.slice(1)}
              {readOnly && <span> · Instagram</span>}
              <input
                type="number"
                required
                step="1"
                min={k === "reach" ? 1 : 0}
                max={2000000000}
                inputMode="numeric"
                readOnly={readOnly}
                value={values[k]}
                onChange={(e) => setValues({ ...values, [k]: e.target.value })}
              />
            </label>
          );
        })}
      </div>
      <div className={css.preview} role="status">
        {parsed.success ? (
          <>
            <span>
              {reactions(parsed.data).toLocaleString("en-US")} interactions
            </span>
            <strong>{engagement(parsed.data).toFixed(2)}% engagement</strong>
          </>
        ) : (
          <span>
            Enter a positive reach and all counts. Use 0 only for measured
            zeros.
          </span>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <button
        className={css.submit}
        type="submit"
        disabled={busy || unchanged || !parsed.success || (locked && !format)}
      >
        {busy ? "Saving…" : "Save metrics"} <ArrowRight size={16} />
      </button>
    </form>
  );
}
