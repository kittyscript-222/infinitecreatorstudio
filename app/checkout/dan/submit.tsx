"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import type { PayResult } from "@/lib/commerce/invoice-pass";
const messages = {
  link: "Open the complete private link you received to pay or check your payment.",
  offline:
    "We couldn’t reach checkout. If you paid, check your payment before trying again.",
  claimed: "This invitation has already been used.",
  owner: "Choose a workspace you own to activate the pass.",
  plan: "This workspace already has billing set up. Contact support to apply your pass.",
  pending:
    "Payment isn’t confirmed yet. If you paid, please check again shortly.",
  refunded: "The payment was refunded.",
  limit: "Too many requests. Try again in 15 minutes.",
};
export default function Submit({
  checkout,
  workspace,
}: {
  checkout: (
    token: string,
    action: "activate" | "pay" | "check",
  ) => Promise<PayResult>;
  workspace?: string;
}) {
  const [pending, setPending] = useState(false);
  const [paid, setPaid] = useState(false);
  const [error, setError] = useState("");
  async function go(action: "pay" | "check" | "activate") {
    if (pending) return;
    setError("");
    setPending(true);
    try {
      const token = location.hash.slice(1);
      const result = await checkout(token, action);
      if ("active" in result) {
        location.replace("/checkout/dan");
        return;
      }
      if ("url" in result) {
        if (action === "pay") location.assign(result.url);
        else setError(messages.pending);
      } else if (result.error === "paid") setPaid(true);
      else setError(messages[result.error]);
    } catch {
      setError(messages.offline);
    } finally {
      setPending(false);
    }
  }
  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      {paid ? (
        <>
          <h2>Payment confirmed</h2>
          {workspace ? (
            <button
              className="button"
              disabled={pending}
              onClick={() => go("activate")}
            >
              Activate pass for {workspace}
            </button>
          ) : (
            <>
              <p>
                Set up your invited Studio account or sign in, then return here
                to activate your month.
              </p>
              <Link className="button" href="/login?request=1&tool=dan">
                Set up my account
              </Link>
              <Link className="blue" href="/login?tool=dan">
                Sign in to activate
              </Link>
            </>
          )}
        </>
      ) : (
        <>
          <button
            className="button"
            disabled={pending}
            onClick={() => go("pay")}
          >
            {pending ? "Checking…" : "Pay $1 with Stripe"}{" "}
            <ArrowUpRight size={18} />
          </button>
          <p>After paying, return to this page to activate your pass.</p>
          <button
            className="blue"
            disabled={pending}
            onClick={() => go("check")}
          >
            Check payment status
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
