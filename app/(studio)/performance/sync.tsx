"use client";
import { reportFailure } from "@/lib/failures";
import { useCallback, useEffect, useState, useRef, useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { refreshInsights } from "./actions";
export default function Sync({
  workspace,
  connection,
  automatic,
}: {
  workspace: string;
  connection: string;
  automatic: boolean;
}) {
  const ran = useRef(false);
  const [pending, start] = useTransition(),
    [message, set] = useState("");
  const run = useCallback(
    (auto: boolean) => {
      start(async () => {
        try {
          set(await refreshInsights(workspace, connection, auto));
        } catch (failure) {
          reportFailure("analytics.refresh", failure);
          set("Refresh failed. Check your connection and try again.");
        }
      });
    },
    [workspace, connection],
  );
  useEffect(() => {
    if (!automatic || ran.current) return;
    ran.current = true;
    run(true);
  }, [automatic, run]);
  return (
    <div className="row">
      <span className="hint" role="status">
        {pending ? "Checking Instagram for posts…" : message}
      </span>
      <button disabled={pending} onClick={() => run(false)}>
        <RefreshCw size={15} /> {pending ? "Refreshing…" : "Refresh"}
      </button>
    </div>
  );
}
