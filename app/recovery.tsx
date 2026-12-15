"use client";
import { useEffect, useState } from "react";
import { digestOf, reportFailure } from "@/lib/failures";
export type RecoveryProps = {
  error: Error & { digest?: string };
  reset: () => void;
};
export default function Recovery({
  error,
  reset,
  root = false,
  studio = false,
}: RecoveryProps & { root?: boolean; studio?: boolean }) {
  const [ref, set] = useState<string>();
  useEffect(() => {
    const digest = digestOf(error);
    const reference =
      digest ?? reportFailure(root ? "browser.root" : "browser.render", error);
    if (reference) set(reference);
  }, [error, root]);
  return (
    <main
      style={{
        maxWidth: 560,
        margin: "10vh auto",
        padding: 28,
        fontFamily: "system-ui,sans-serif",
        color: "#202535",
        background: "white",
        borderRadius: 16,
        border: "1px solid #dce4f4",
      }}
    >
      <p style={{ color: "#3159dc", fontWeight: 600 }}>
        Infinite Creator Studio
      </p>
      <div role="alert">
        <h1 style={{ fontSize: 30 }}>We couldn’t open this view</h1>
        <p>
          Check your connection and try again. If you just saved, posted or
          paid, check its status before repeating the action.
        </p>
      </div>
      {ref && (
        <p style={{ fontSize: 14, overflowWrap: "anywhere" }}>
          Support reference · {ref}
        </p>
      )}
      <div
        style={{
          display: "flex",
          gap: 18,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <button
          onClick={reset}
          style={{
            background: "#3159dc",
            color: "white",
            border: 0,
            borderRadius: 10,
            padding: "12px 20px",
            cursor: "pointer",
          }}
        >
          Try again
        </button>
        <a href={studio ? "/overview" : "/"} style={{ color: "#3159dc" }}>
          {studio ? "Return to workspace" : "Return home"}
        </a>
      </div>
    </main>
  );
}
