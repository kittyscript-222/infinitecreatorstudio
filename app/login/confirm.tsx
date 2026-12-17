"use client";

import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";

export function ConfirmEmail({
  admin,
  fromLink,
}: {
  admin: boolean;
  fromLink: boolean;
}) {
  const [linkCode, setLinkCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(!fromLink);
  useEffect(() => {
    if (!fromLink) return;
    const value = window.location.hash.slice(1);
    if (/^[a-f0-9]{32}$/.test(value)) setLinkCode(value);
    if (value)
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    setReady(true);
  }, [fromLink]);

  if (!ready) return <p role="status">Checking the link…</p>;
  return (
    <form
      method="post"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const code =
          linkCode ||
          String(new FormData(event.currentTarget).get("code") ?? "")
            .trim()
            .toLowerCase();
        if (!/^[a-f0-9]{32}$/.test(code)) {
          setError("Paste the full 32-character code from your email.");
          return;
        }
        setBusy(true);
        setError("");
        try {
          const response = await fetch("/api/auth/confirm", {
            method: "POST",
            headers: { "Content-Type": "application/octet-stream" },
            body: code,
            redirect: "error",
            signal: AbortSignal.timeout(15000),
          });
          if (response.status === 204) {
            window.location.replace(admin ? "/ops" : "/overview");
            return;
          }
          setError(
            response.status === 401
              ? "This link or code is invalid, expired or already used. Request a new email."
              : response.status === 403
                ? "We couldn’t confirm access. Try signing in again from the original browser."
                : "Sign-in is temporarily unavailable. Please try again in a moment.",
          );
        } catch {
          setError(
            "We couldn’t reach the studio. Check your connection and try again.",
          );
        }
        setBusy(false);
      }}
    >
      {linkCode ? (
        <p>
          Continue only if you requested this email. This will sign you in on
          this device.
        </p>
      ) : (
        <>
          {fromLink && (
            <p>
              This link is incomplete. You can still sign in with the code in
              your email.
            </p>
          )}
          <label>
            Sign-in code
            <input
              name="code"
              type="password"
              autoComplete="one-time-code"
              required
              placeholder="Paste the code from your email"
              maxLength={64}
            />
          </label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button disabled={busy}>
        {busy
          ? "Signing in…"
          : admin
            ? "Continue to owner portal"
            : "Continue to studio"}{" "}
        <ArrowRight size={18} />
      </button>
    </form>
  );
}
