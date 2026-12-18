"use client";
import { useActionState, useRef, useState } from "react";
import { Copy, Check } from "lucide-react";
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
