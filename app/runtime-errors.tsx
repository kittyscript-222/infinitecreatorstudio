"use client";
import { useEffect, useState } from "react";
import { ignored, reportFailure } from "@/lib/failures";
export default function RuntimeErrors() {
  const [reference, set] = useState("");
  useEffect(() => {
    function notify(
      operation: "browser.error" | "browser.promise",
      cause: unknown,
    ) {
      if (ignored(cause)) return;
      const ref = reportFailure(operation, cause);
      if (ref) set(ref);
    }
    function failed(e: ErrorEvent) {
      if (
        e.defaultPrevented ||
        !e.error ||
        !e.filename.startsWith(location.origin + "/")
      )
        return;
      notify("browser.error", e.error);
    }
    function rejected(e: PromiseRejectionEvent) {
      if (!e.defaultPrevented) notify("browser.promise", e.reason);
    }
    window.addEventListener("error", failed);
    window.addEventListener("unhandledrejection", rejected);
    return () => {
      window.removeEventListener("error", failed);
      window.removeEventListener("unhandledrejection", rejected);
    };
  }, []);
  if (!reference) return null;
  return (
    <aside
      className="panel fields"
      style={{
        position: "fixed",
        bottom: "max(6rem,env(safe-area-inset-bottom))",
        left: "50%",
        transform: "translateX(-50%)",
        width: "min(90vw,440px)",
        zIndex: 9999,
        boxShadow: "0 8px 32px #18284c26",
      }}
    >
      <div role="alert">
        <strong>Something went wrong</strong>
        <p>
          Check whether your last change went through. Keep a copy of unsaved
          work before refreshing.
        </p>
        <span className="hint">Support reference · {reference}</span>
      </div>
      <button className="secondary small" onClick={() => set("")}>
        Dismiss
      </button>
    </aside>
  );
}
