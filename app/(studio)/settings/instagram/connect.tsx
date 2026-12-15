"use client";
import { reportFailure } from "@/lib/failures";
import { useState, useEffect } from "react";

export default function Connect({
  workspace,
  pendingUntil,
}: {
  workspace: string;
  pendingUntil?: number;
}) {
  const [error, say] = useState(""),
    [pending, wait] = useState(false),
    [expired, expire] = useState(false);
  useEffect(() => {
    expire(false);
    const timer = pendingUntil
      ? window.setTimeout(
          () => expire(true),
          Math.max(0, pendingUntil - Date.now()),
        )
      : undefined;
    // Back navigation can restore the disabled button from the browser cache.
    function returned(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener("pageshow", returned);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pageshow", returned);
    };
  }, [pendingUntil]);
  return (
    <>
      {pendingUntil && (
        <p role="status">
          {expired
            ? "The last sign-in expired. Start again below."
            : "Waiting for Meta. Finish in the original tab. Starting again cancels that attempt."}
        </p>
      )}
      <p className="hint">
        Select one professional Instagram account and finish in this browser
        within 10 minutes. Meta will bring you back here.
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={async () => {
          wait(true);
          say("");
          try {
            const res = await fetch("/api/instagram/connect", {
              method: "POST",
              headers: { "x-workspace": workspace },
              redirect: "error",
              signal: AbortSignal.timeout(15000),
            });
            if (res.status === 403) throw Error("workspace");
            if (!res.ok) throw Error();
            const { url } = await res.json();
            window.location.assign(url);
          } catch (e) {
            reportFailure("instagram.connect", e);
            say(
              e instanceof Error && e.message === "workspace"
                ? "Refresh and check that you’re in the correct workspace with owner or admin access."
                : "Could not start the connection. Check your sign-in and try again.",
            );
            wait(false);
          }
        }}
      >
        {pending
          ? "Opening Meta…"
          : pendingUntil
            ? "Restart Instagram sign-in"
            : "Connect Instagram"}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
