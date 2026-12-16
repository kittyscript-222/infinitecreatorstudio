"use client";
import { useActionState } from "react";
import type { PermissionResult } from "@/lib/instagram-permissions";

const advice = {
  unknown:
    "Meta couldn’t confirm access. Try again later or review permissions in Meta.",
  limit: "Too many checks. Wait ten minutes before trying again.",
  expired: "Reconnect this account to renew access.",
  direct:
    "This connection uses Instagram directly. Review Studio access in Instagram’s Apps and websites, then reconnect and refresh Performance.",
};
const labels = {
  insights: "Performance insights",
  comments: "Comments",
  messages: "Direct messages",
  publishing: "Publishing",
};
export default function PermissionCheck({
  action,
  denied,
}: {
  action: () => Promise<PermissionResult>;
  denied: boolean;
}) {
  const [result, run, pending] = useActionState(async () => action(), null);
  return (
    <section className="fields">
      <h3>Account access</h3>
      {denied && (
        <p className="hint">
          The last import couldn’t read Insights. Posts without reach stay
          unranked.
        </p>
      )}
      <form action={run}>
        <button className="secondary small" disabled={pending}>
          {pending ? "Checking…" : "Check permissions"}
        </button>
      </form>
      <div role="status" aria-busy={pending}>
        {!pending &&
          result &&
          (typeof result === "string" ? (
            <p>{advice[result]}</p>
          ) : (
            <>
              <dl>
                {Object.keys(labels).map((key) => {
                  const name = key as keyof typeof labels;
                  const status = result[name];
                  return (
                    status && (
                      <div key={key} className="row">
                        <dt>{labels[name]}</dt>
                        <dd>
                          {status === "listed"
                            ? "Listed by Meta"
                            : status === "missing"
                              ? "Missing"
                              : "Unconfirmed"}
                        </dd>
                      </div>
                    )
                  );
                })}
              </dl>
              <p className="hint">
                {Object.values(result).includes("missing")
                  ? "Ask the app owner to enable the missing permissions in Meta’s Unified Login configuration. Then reconnect the same account and approve the requested access."
                  : "Listed permissions don’t guarantee access to every post. Check the selected account, app review and asset assignments in Meta if a feature still fails."}
              </p>
            </>
          ))}
      </div>
    </section>
  );
}
