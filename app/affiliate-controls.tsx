"use client";
import { useActionState, useRef, useState } from "react";
import { Copy, Check } from "lucide-react";
import { monthlyPlans } from "@/lib/pricing";
import css from "./affiliate.module.css";
type Message = { error: string } | { notice: string };
export function AffiliateForm({
  action,
  children,
}: {
  action: (form: FormData) => Promise<Message>;
  children: React.ReactNode;
}) {
  const [result, submit, busy] = useActionState(
    async (_: Message | null, data: FormData) => action(data),
    null,
  );
  return (
    <form action={submit}>
      <fieldset className={css.actions} disabled={busy}>
        {children}
      </fieldset>
      {busy ? (
        <small role="status">Saving…</small>
      ) : (
        result &&
        ("error" in result ? (
          <small role="alert">{result.error}</small>
        ) : (
          <small role="status">{result.notice}</small>
        ))
      )}
    </form>
  );
}
export function CopyLink({ link }: { link: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [state, setState] = useState("");
  return (
    <div className={css.copy}>
      <input
        ref={ref}
        readOnly
        value={link}
        aria-label="Referral link"
        onFocus={(e) => e.target.select()}
      />
      <button
        type="button"
        className="secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            setState("Copied");
          } catch {
            ref.current?.focus();
            ref.current?.select();
            setState("Copy the selected link");
          }
        }}
      >
        {state === "Copied" ? <Check size={16} /> : <Copy size={16} />}
        <span aria-live="polite">{state || "Copy link"}</span>
      </button>
    </div>
  );
}

export function ShareKit({ link }: { link: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [message, notify] = useState("");
  const [channel, pick] = useState("Post");
  const variants = [
    [
      "Post",
      "One recording can become a week of posts. Infinite Creator Studio helps you pick clips, draft carousels and plan what goes out next.",
    ],
    [
      "Story",
      "Have a long video sitting in your camera roll? Turn it into shorter clips in Infinite Creator Studio.",
    ],
    [
      "Newsletter",
      "If you’re planning next week’s content, try starting with a video you’ve already recorded. Infinite Creator Studio lets you review the highlights, turn them into drafts and lay them out on a calendar.",
    ],
  ];
  const text =
    "Affiliate link · I earn a commission if you buy through this link.\n\n" +
    variants.find(([key]) => key === channel)![1] +
    "\n" +
    link;
  const [sales, setSales] = useState("1");
  const [price, setPrice] = useState<number>(monthlyPlans.STUDIO_MONTH.dollars);
  return (
    <details className="inset my-4">
      <summary>Sharing kit and earnings calculator</summary>
      <div className="fields mt-4">
        <div className="actions-inline">
          {variants.map(([key]) => (
            <button
              key={key}
              type="button"
              aria-pressed={channel === key}
              className={key === channel ? "small" : "secondary small"}
              onClick={() => {
                pick(key);
                notify("");
              }}
            >
              {key}
            </button>
          ))}
        </div>
        <label>
          Suggested copy · keep the disclosure visible
          <textarea
            ref={ref}
            rows={7}
            readOnly
            value={text}
            onFocus={(e) => e.target.select()}
          />
        </label>
        <button
          type="button"
          className="secondary small"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              notify("Copied with disclosure");
            } catch {
              ref.current?.focus();
              ref.current?.select();
              notify("Copy the selected text");
            }
          }}
        >
          Copy suggested text
        </button>
        <span role="status">{message}</span>
        <h3>Estimate earnings</h3>
        <label>
          Monthly plan
          <select
            value={price}
            onChange={(e) => setPrice(Number(e.target.value))}
          >
            {Object.values(monthlyPlans).map((plan) => (
              <option key={plan.name} value={plan.dollars}>
                {plan.name} · ${plan.dollars}
              </option>
            ))}
          </select>
        </label>
        <label>
          Eligible full-price payments
          <input
            type="number"
            value={sales}
            min={0}
            max={10000}
            step={1}
            onChange={(e) => setSales(e.target.value)}
          />
        </label>
        <output>
          {/^\d{1,5}$/.test(sales) && Number(sales) <= 10000
            ? new Intl.NumberFormat("en-US", {
                style: "currency",
                currency: "USD",
              }).format((price * Number(sales)) / 5) + " at 20% before refunds"
            : "Enter a whole number from 0 to 10,000."}
        </output>
        <small>
          This example assumes full payment on every sale. Actual earnings
          depend on eligible invoices and refunds.
        </small>
      </div>
    </details>
  );
}
