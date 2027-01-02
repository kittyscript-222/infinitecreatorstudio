"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import Link from "next/link";

type Mode = "login" | "request" | "setup";
export function PasswordForm({
  mode,
  admin,
  destination,
  googleSetup = false,
}: {
  mode: Mode;
  admin: boolean;
  destination: string;
  googleSetup?: boolean;
}) {
  const token = useRef("");
  const [ready, setReady] = useState(mode !== "setup" || googleSetup);
  const [busy, setBusy] = useState(false);
  const [visible, show] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [saved, setSaved] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const invite = !admin && destination === "/checkout/dan";
  const requestUrl = invite ? "/login?request=1&tool=dan" : "/login?request=1";
  const signInUrl = invite ? "/login?tool=dan" : "/login";
  const login = mode === "login" || saved;
  const setup = mode === "setup" && !saved;
  useEffect(() => {
    if (mode !== "setup" || googleSetup) return;
    const value = window.location.hash.slice(1);
    if (/^[a-f0-9]{64}$/.test(value)) token.current = value;
    if (value)
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    setReady(true);
  }, [mode, googleSetup]);
  if (!ready) return <p role="status">Checking your link…</p>;
  if (setup && !googleSetup && !token.current)
    return (
      <p role="alert">
        This link is incomplete.{" "}
        <a className="blue" href={requestUrl}>
          Request another setup link
        </a>
      </p>
    );
  if (sent)
    return (
      <>
        <h1>Check your email</h1>
        <p role="status">
          If your address has access, you’ll receive a link to set your username
          and password. It expires in 15 minutes.
        </p>
        {invite && (
          <p>
            If the link doesn’t arrive, confirm the address with the person who
            invited you. The checkout passcode alone can’t create a Studio
            account.
          </p>
        )}
        <a className="blue" href={requestUrl}>
          Try another email
        </a>
      </>
    );
  return (
    <>
      <h1>
        {login
          ? admin
            ? "Owner sign in"
            : "Open your studio"
          : setup
            ? "Choose your sign-in"
            : "Set or reset password"}
      </h1>
      {saved && (
        <p role="status">Password saved. Sign in with your new password.</p>
      )}
      {!login && (
        <p>
          {setup
            ? "Confirm your email and choose a username and password. Saving signs you out on all devices."
            : "Use your account or invitation email. We’ll send a link to set your username and password."}
        </p>
      )}
      <form
        key={saved ? "saved" : mode}
        method="post"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const values = new FormData(event.currentTarget);
          const password = String(values.get("password") ?? "");
          const username = String(values.get("username") ?? "").trim();
          if (
            setup &&
            Array.from(password.normalize("NFC").trim()).length < 15
          ) {
            setError(
              "Use at least 15 characters, excluding spaces at the ends.",
            );
            return;
          }
          if (setup && password !== values.get("confirm")) {
            setError("The passwords don’t match. Please check both fields.");
            return;
          }
          setBusy(true);
          setError("");
          try {
            const result = await fetch("/api/auth/password", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              redirect: "error",
              signal: AbortSignal.timeout(20000),
              body: JSON.stringify(
                login
                  ? {
                      mode: "login",
                      identifier: values.get("identifier"),
                      password,
                    }
                  : {
                      mode,
                      email: values.get("email"),
                      ...(!setup && invite ? { tool: "dan" } : {}),
                      ...(setup
                        ? {
                            username,
                            password,
                            token: token.current || undefined,
                          }
                        : {}),
                    },
              ),
            });
            if (result.status === 204 && login) {
              window.location.replace(destination);
              return;
            }
            if (result.status === 204 && setup) {
              token.current = "";
              setIdentifier(username);
              show(false);
              setSaved(true);
              window.history.replaceState(null, "", signInUrl);
            } else if (result.status === 202) setSent(true);
            else
              setError(
                result.status === 429
                  ? "Too many attempts. Please wait 15 minutes and try again."
                  : result.status === 409
                    ? "That username is taken. Choose another one."
                    : result.status === 401 && setup
                      ? googleSetup
                        ? "Confirm your email and sign in with Google again to continue."
                        : "Check your email address. If this link expired or was already used, request a new one."
                      : result.status === 400 && setup
                        ? "Check your email, username and password length."
                        : login &&
                            (result.status === 401 || result.status === 400)
                          ? "The username or password didn’t match. Try again or reset your password."
                          : "We couldn’t complete that request. Please try again in a moment.",
              );
          } catch {
            setError("Check your connection and try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {login ? (
          <label>
            Username or email
            <input
              name="identifier"
              autoCorrect="off"
              enterKeyHint="next"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              defaultValue={identifier}
              required
              maxLength={254}
            />
          </label>
        ) : (
          <label>
            Email address
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              maxLength={254}
            />
          </label>
        )}
        {setup && (
          <div>
            <label htmlFor="username">Username</label>
            <input
              id="username"
              name="username"
              autoCorrect="off"
              enterKeyHint="next"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              minLength={3}
              maxLength={32}
              pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,31}"
              aria-describedby="username-help"
            />
            <small id="username-help">
              3–32 letters, digits, periods, underscores or hyphens. Start with
              a letter or digit.
            </small>
          </div>
        )}
        {(setup || login) && (
          <>
            <div>
              <label htmlFor="password">
                {login ? "Password" : "New password"}
              </label>
              <div className="password-field">
                <input
                  id="password"
                  type={visible ? "text" : "password"}
                  name="password"
                  required
                  maxLength={256}
                  autoComplete={login ? "current-password" : "new-password"}
                  aria-describedby={setup ? "password-help" : undefined}
                />
                <button
                  type="button"
                  className="bare"
                  aria-label={visible ? "Hide password" : "Show password"}
                  onClick={() => show(!visible)}
                >
                  {visible ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
              {setup && (
                <small id="password-help">
                  Use at least 15 characters. A few unrelated words work well.
                </small>
              )}
            </div>
            {setup && (
              <label>
                Confirm password
                <input
                  name="confirm"
                  type={visible ? "text" : "password"}
                  autoComplete="new-password"
                  maxLength={256}
                  required
                />
              </label>
            )}
          </>
        )}
        {error && (
          <div role="alert">
            {error}
            {setup && (
              <div>
                <Link className="blue" href={requestUrl}>
                  Start again →
                </Link>
              </div>
            )}
          </div>
        )}
        <button disabled={busy}>
          {busy
            ? "Please wait…"
            : login
              ? "Sign in"
              : setup
                ? "Save password"
                : "Send setup link"}{" "}
          <ArrowRight size={18} />
        </button>
      </form>
      {setup && (
        <Link className="blue" href={signInUrl}>
          ← Back to sign in
        </Link>
      )}
      {login && (
        <Link className="blue" href={requestUrl}>
          First time here or forgot your password?
        </Link>
      )}
    </>
  );
}
