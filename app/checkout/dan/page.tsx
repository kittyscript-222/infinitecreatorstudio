import { LockKeyhole, CircleCheck } from "lucide-react";
import Link from "next/link";
import { track } from "@/lib/trace";
import { redirect } from "next/navigation";
import { Brand, Radar } from "@/app/brand";
import { auth, requireWorkspace } from "@/lib/auth";
import {
  billing,
  activePass,
  reservedInvitation,
  recoverPass,
} from "@/lib/commerce/plans";
import { invoicePayment, type PayResult } from "@/lib/commerce/invoice-pass";
import { workspacePage } from "@/lib/site-metadata";
import { reportFailure } from "@/lib/failures";
import { monthlyPlans } from "@/lib/pricing";
import { cookies } from "next/headers";
import "../../login/login.css";
import styles from "./page.module.css";
import Submit from "./submit";

export const metadata = workspacePage("Private invitation");
const messages = {
  offline: "Checkout is unavailable right now. Please try again later.",
  owner: "Sign in with your verified workspace owner account.",
  limit: "Too many attempts. Please wait 15 minutes before trying again.",
  claimed: "This invitation has already been reserved or used.",
  plan: "This workspace already has a subscription or a checkout in progress. Check your billing settings first.",

  pending: "Waiting for payment confirmation.",
};

export default async function Invitation({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string; error?: string }>;
}) {
  const account = (await auth())?.user;
  const signedIn = account?.id ? await requireWorkspace() : null;
  const workspace = signedIn?.workspace;
  const id = workspace?.id;
  const info =
    signedIn && id && workspace?.role === "owner"
      ? await billing(signedIn.user.id, id)
      : null;
  const query = await searchParams;
  const error =
    typeof query.error === "string" && Object.hasOwn(messages, query.error)
      ? messages[query.error as keyof typeof messages]
      : null;
  const active = activePass(info);
  const pending =
    reservedInvitation(info) &&
    (query.checkout === "returned" || query.error === "pending");
  async function checkPayment() {
    "use server";
    return track("action.billing.checkPayment", async () => {
      const latest = await requireWorkspace();
      if (
        !id ||
        id !== latest.workspace.id ||
        latest.workspace.role !== "owner"
      )
        redirect("/checkout/dan?error=owner");
      const state = await recoverPass(latest.user.id, id).catch(
        (issue: unknown) => {
          reportFailure("billing.session", issue);
          return "offline";
        },
      );
      redirect(
        state === "refresh"
          ? "/checkout/dan"
          : "/checkout/dan?checkout=returned&error=" + state,
      );
    });
  }
  async function checkout(
    token: string,
    action: "activate" | "pay" | "check",
  ): Promise<PayResult> {
    "use server";
    return track("action.billing.privateCheckout", async () => {
      const jar = await cookies();
      const credential = token || jar.get("studio-private-pass")?.value;
      const claim = action === "activate";
      const latest = claim ? await requireWorkspace() : null;
      if (
        claim &&
        (!latest ||
          !id ||
          id !== latest.workspace.id ||
          latest.workspace.role !== "owner")
      )
        return { error: "owner" } as const;
      try {
        const result = await invoicePayment(
          credential,
          latest
            ? { user: latest.user.id, workspace: latest.workspace.id }
            : undefined,
          undefined,
          action === "pay",
        );
        if (
          token &&
          ("url" in result || ("error" in result && result.error === "paid"))
        ) {
          jar.set("studio-private-pass", token, {
            httpOnly: true,
            secure: process.env.APP_URL?.startsWith("https://"),
            sameSite: "lax",
            maxAge: 86400 * 7,
            path: "/checkout/dan",
          });
        }
        if ("active" in result)
          jar.set("studio-private-pass", "", {
            maxAge: 0,
            path: "/checkout/dan",
          });
        return result;
      } catch (issue) {
        reportFailure("billing.session", issue);
        return { error: "offline" } as const;
      }
    });
  }
  return (
    <main className="login">
      <Radar />
      <section>
        <div className="dark">
          <Brand />
        </div>
        <div className={"panel " + styles.card}>
          <div className="eyebrow blue">
            <LockKeyhole size={15} aria-hidden />
            Private invitation
          </div>
          {info?.intro_payment &&
          info.plan === "STUDIO_PASS" &&
          info.status === "refunded" ? (
            <>
              <h1>Payment refunded</h1>
              <p>Your pass has ended. You won’t be charged again.</p>
            </>
          ) : (info?.intro_payment || info?.intro_subscription) && !active ? (
            <>
              <h1>Invitation redeemed</h1>
              <p>
                This invitation has already been used. See Billing for your
                payment details.
              </p>
              <Link className="button" href="/billing">
                View billing →
              </Link>
            </>
          ) : active && info?.valid_until ? (
            <>
              <h1>Welcome to Studio, Dan.</h1>
              <p role="status">
                <CircleCheck size={18} /> Your Studio pass is active for{" "}
                <strong>{workspace?.name}</strong>.
              </p>
              <p>
                Access ends on{" "}
                {new Date(info.valid_until)
                  .toISOString()
                  .slice(0, 16)
                  .replace("T", " ")}{" "}
                UTC. You won’t be charged again.
              </p>
              <Link className="button" href="/overview">
                Open Studio →
              </Link>
            </>
          ) : pending ? (
            <>
              <h1>Confirming payment</h1>
              <p role="status">
                Your access will appear here once Stripe confirms the payment.
                You don’t need to pay again.
              </p>
              {error && query.error !== "pending" && (
                <p role="alert">{error}</p>
              )}
              <form action={checkPayment}>
                <button type="submit">Check payment status</button>
              </form>
              <Link className="blue" href="/checkout/dan">
                Back to invitation
              </Link>
            </>
          ) : (
            <>
              <h1>One month of Studio</h1>
              <p>
                For Dan · Pay securely by card. No email or sign-in required to
                pay.
              </p>
              <div className={styles.amount}>
                <strong>$1</strong>
                <div>
                  USD once
                  <span>No subscription or renewal</span>
                </div>
              </div>
              <p>
                Includes one brand and {monthlyPlans.STUDIO_MONTH.credits} AI
                credits.
              </p>
              <Submit
                checkout={checkout}
                workspace={
                  workspace?.role === "owner" ? workspace.name : undefined
                }
              />
            </>
          )}
        </div>
      </section>
    </main>
  );
}
