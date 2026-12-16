"use client";
import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { GripVertical, ArrowUp, ArrowDown, Trash2, Mail } from "lucide-react";
import {
  options,
  palette,
  paragraphs,
  personalize,
  type Options,
} from "@/lib/commerce/letters";
import { reportFailure } from "@/lib/failures";
import { saveLetter } from "./actions";
import css from "./letter.module.css";
type Initial = {
  subject: string;
  body: string;
  settings?: Options;
  id?: string;
  revision?: number;
};
export default function Composer({
  workspace,
  account,
  initial,
  ai,
  tags,
  brand,
}: {
  workspace: string;
  account?: string;
  initial: Initial;
  ai: boolean;
  tags: string[];
  brand: string;
}) {
  const router = useRouter();
  const [subject, title] = useState(initial.subject),
    [blocks, set] = useState(() => {
      const parts = paragraphs(initial.body);
      return initial.id && parts.length && parts.length <= 16
        ? parts
        : [initial.body];
    }),
    [o, update] = useState(initial.settings ?? options.parse({})),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [compact, narrow] = useState(false);
  const source = useRef<number | null>(null),
    pending = useRef<string | undefined>(undefined);
  function move(i: number, j: number) {
    if (j < 0 || j >= blocks.length || i === j) return;
    const copy = [...blocks];
    copy.splice(j, 0, ...copy.splice(i, 1));
    set(copy);
  }
  const body = blocks
    .map((v) => v.trim())
    .filter(Boolean)
    .join("\n\n");
  const words = body ? body.split(/\s+/).length : 0;
  async function save(mode: string) {
    if (busy) return;
    wait(true);
    warn("");
    if (mode === "ai") pending.current ??= crypto.randomUUID();
    try {
      const result = await saveLetter(
        workspace,
        account,
        { subject, body, ...o },
        mode === "ai" ? pending.current : undefined,
        mode === "save" && initial.id
          ? { id: initial.id, revision: initial.revision! }
          : undefined,
      );
      pending.current = undefined;
      if (result.id) {
        router.push("/audience/campaigns?result=saved&edit=" + result.id);
        router.refresh();
      } else warn(result.error || "Review the fields and try again.");
    } catch (e) {
      reportFailure("audience.writer", e);
      warn(
        "Save unconfirmed. Check recent campaigns before retrying. Your text is still here.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <form
      className={css.compose}
      onSubmit={(e) => {
        e.preventDefault();
        void save("save");
      }}
    >
      <fieldset disabled={busy} className="panel fields">
        <div className="row">
          <h2>{initial.id ? "Edit newsletter" : "New newsletter"}</h2>
          <small>
            {words} words · {Math.max(1, Math.ceil(words / 200))} min read
          </small>
        </div>
        <div className="pair">
          <label>
            Audience
            <select
              value={o.segment}
              onChange={(e) =>
                update({ ...o, segment: e.target.value as Options["segment"] })
              }
            >
              {["Everyone", "Customers", "Prospects"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            With tag
            <input
              list="mail-tags"
              value={o.tag}
              placeholder="All tags"
              maxLength={40}
              onChange={(e) => update({ ...o, tag: e.target.value })}
            />
            <datalist id="mail-tags">
              {tags.map((tag) => (
                <option key={tag}>{tag}</option>
              ))}
            </datalist>
          </label>
        </div>
        <small>
          Customers have a paid, unrevoked order. Prospects have never
          purchased. Lists belong to the workspace.
        </small>
        <label>
          Subject
          <input
            required
            value={subject}
            maxLength={140}
            onChange={(e) => title(e.target.value)}
            placeholder="What I learned this week"
          />
        </label>
        <label>
          Inbox preview
          <input
            maxLength={140}
            value={o.preheader}
            onChange={(e) => update({ ...o, preheader: e.target.value })}
            placeholder="A reason to open your letter"
          />
        </label>
        {blocks.map((value, i) => (
          <div
            key={i}
            className={css.block}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              if (source.current !== null) {
                e.preventDefault();
                move(source.current, i);
                source.current = null;
              }
            }}
          >
            <div className={css.tools}>
              <span
                draggable
                onDragStart={(e) => {
                  source.current = i;
                  e.dataTransfer.setData("text/plain", String(i));
                }}
                onDragEnd={() => (source.current = null)}
              >
                <GripVertical size={17} /> Section {i + 1}
              </span>
              {blocks.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label={"Move section " + (i + 1) + " up"}
                    disabled={!i}
                    onClick={() => move(i, i - 1)}
                  >
                    <ArrowUp size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label={"Move section " + (i + 1) + " down"}
                    disabled={i === blocks.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    <ArrowDown size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label={"Remove section " + (i + 1)}
                    onClick={() => set(blocks.filter((_, j) => j !== i))}
                  >
                    <Trash2 size={16} />
                  </button>
                </>
              )}
            </div>
            <textarea
              aria-label={i ? "Message " + (i + 1) : "Message"}
              rows={blocks.length === 1 ? 8 : 4}
              value={value}
              maxLength={10000}
              onChange={(e) =>
                set(blocks.map((b, j) => (j === i ? e.target.value : b)))
              }
              placeholder="Write to one reader, or paste your notes…"
            />
          </div>
        ))}
        <div className="row">
          <button
            className="secondary small"
            type="button"
            disabled={blocks.length >= 16}
            onClick={() => set([...blocks, ""])}
          >
            + Add section
          </button>
          <small>{body.length.toLocaleString()} / 10,000</small>
        </div>
        <small>
          Use {"{{first_name}}"} in the message. Missing names become “there”.
        </small>
        <div className="pair">
          <label>
            Button text
            <input
              maxLength={140}
              value={o.button}
              placeholder="Optional"
              onChange={(e) => update({ ...o, button: e.target.value })}
            />
          </label>
          <label>
            Destination
            <select
              value={o.destination}
              onChange={(e) =>
                update({
                  ...o,
                  destination: e.target.value as Options["destination"],
                })
              }
            >
              <option>Store</option>
              <option>External</option>
            </select>
          </label>
        </div>
        {o.destination === "External" && (
          <label>
            HTTPS link
            <input
              type="url"
              required={!!o.button}
              value={o.link}
              onChange={(e) => update({ ...o, link: e.target.value })}
            />
          </label>
        )}
        <details open={!!o.alternate || undefined}>
          <summary>Test two subject lines</summary>
          <p className="hint">
            Include a store button and at least two recipients. Each half gets
            one subject. Compare paid orders from each link after sending.
          </p>
          <label>
            Subject B
            <input
              maxLength={140}
              value={o.alternate}
              onChange={(e) => update({ ...o, alternate: e.target.value })}
            />
          </label>
        </details>
        {error && <p role="alert">{error}</p>}
        <button disabled={!body || body.length > 10000}>
          {busy ? "Saving…" : initial.id ? "Update draft" : "Save for review"}
        </button>
        {initial.id && (
          <button
            type="button"
            className="secondary"
            onClick={() => save("copy")}
          >
            Save as a copy
          </button>
        )}
        {ai && (
          <>
            <button
              className="secondary"
              type="button"
              disabled={!body || !subject.trim()}
              onClick={() => save("ai")}
            >
              Draft with Claude · 3 credits
            </button>
            <small>
              Sends the subject, message and voice and reader guidance to
              Claude. Saves a new draft with one subject. Subscriber records
              stay private.
            </small>
          </>
        )}
      </fieldset>
      <section className={css.preview}>
        <div className="row">
          <strong>
            <Mail size={16} /> Preview
          </strong>
          <button
            className="secondary small"
            type="button"
            aria-pressed={compact}
            onClick={() => narrow(!compact)}
          >
            Mobile
          </button>
        </div>
        <div className={css.choices}>
          {Object.keys(palette).map((k) => (
            <button
              type="button"
              key={k}
              className="secondary small"
              aria-pressed={k === o.theme}
              onClick={() => update({ ...o, theme: k as Options["theme"] })}
            >
              {k}
            </button>
          ))}
        </div>
        <div
          className={css.paper}
          style={{
            borderColor: palette[o.theme],
            maxWidth: compact ? 340 : 540,
          }}
        >
          <div className={css.inbox}>
            <strong>{subject || "Your subject"}</strong>
            <br />
            {o.preheader || "Inbox preview"}
          </div>
          <strong style={{ color: palette[o.theme] }}>{brand}</strong>
          <h2
            style={{
              fontFamily: o.theme === "Editorial" ? "Georgia" : undefined,
            }}
          >
            {subject || "Dear reader,"}
          </h2>
          {paragraphs(body || "Your message will appear here.").map((p, i) => (
            <p key={i}>{personalize(p, "Alex")}</p>
          ))}
          {o.button && (
            <span style={{ background: palette[o.theme] }}>{o.button}</span>
          )}
          <hr />
          <small>Mailing address · Unsubscribe</small>
        </div>
        <small>
          Sample reader · Alex. Delivery adds the sender and unsubscribe
          details.
        </small>
      </section>
    </form>
  );
}
