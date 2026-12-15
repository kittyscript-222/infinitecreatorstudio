"use client";
import { reportFailure } from "@/lib/failures";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Status = "current" | "new" | "changed" | "offline";

export default function InboxUpdates({
  check,
  filtered,
}: {
  check: () => Promise<Status>;
  filtered: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("current");
  useEffect(() => {
    let disposed = false,
      pending = false;
    async function poll() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const next = await check();
        if (!disposed) setStatus(next);
      } catch (failure) {
        reportFailure("inbox.poll", failure);
        if (!disposed) setStatus("offline");
      } finally {
        pending = false;
      }
    }
    const timer = window.setInterval(poll, 30000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [check]);

  return (
    <div className="fields">
      <span className="hint" role="status">
        {status === "current" &&
          "Checking for new Instagram activity every 30 seconds."}
        {status === "offline" &&
          "Couldn’t check for updates. Retrying shortly."}
        {status === "changed" &&
          "Your account changed. Refresh before continuing."}
        {status === "new" &&
          (filtered
            ? "New Instagram activity. Some conversations may be outside this view."
            : "New Instagram activity available.")}
        {status !== "current" && " Copy unsaved work before refreshing."}
      </span>
      {status !== "current" && (
        <button
          className="secondary"
          type="button"
          onClick={() => router.refresh()}
        >
          Refresh inbox
        </button>
      )}
    </div>
  );
}
