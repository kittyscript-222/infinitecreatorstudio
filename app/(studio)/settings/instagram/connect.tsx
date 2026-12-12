"use client";
import { useState } from "react";
export default function Connect({ workspace }: { workspace: string }) {
  const [error, say] = useState(false),
    [pending, wait] = useState(false);
  return (
    <>
      <button
        disabled={pending}
        onClick={async () => {
          wait(true);
          try {
            const res = await fetch("/api/instagram/connect", {
              method: "POST",
              headers: { "x-workspace": workspace },
            });
            if (!res.ok) throw Error();
            const { url } = await res.json();
            window.location.assign(url);
          } catch {
            say(true);
            wait(false);
          }
        }}
      >
        Connect Instagram
      </button>
      {error && (
        <p role="alert">
          Could not start the connection. Refresh and try again.
        </p>
      )}
    </>
  );
}
