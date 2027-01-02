import { LockKeyhole, ArrowUpRight, CircleCheck } from "lucide-react";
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
import {
  guestCheckout,
  privateCheckout,
  privateCheckoutEnabled,
} from "@/lib/commerce/private-checkout";
import { workspacePage } from "@/lib/site-metadata";
import { reportFailure } from "@/lib/failures";
import { monthlyPlans } from "@/lib/pricing";
import "../../login/login.css";
import styles from "./page.module.css";
import Submit from "./submit";

export const metadata = workspacePage("Private invitation");
const messages = {
  invite:
    "Check that you entered the email invited to Studio. If you already have billing set up, sign in to continue.",
  offline: "Checkout is unavailable right now. Please try again later.",
  owner: "Sign in with your verified workspace owner account.",
  limit: "Too many attempts. Please wait 15 minutes before trying again.",
  claimed: "This invitation has already been reserved or used.",
  plan: "This workspace already has a subscription or a checkout in progress. Check your billing settings first.",
  denied: "That passcode didn’t match. Please try again.",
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
  async function checkout(form: FormData) {
    "use server";
    return track("action.billing.privateCheckout", async () => {
      if (!id && (await auth())?.user?.id) redirect("/checkout/dan");
      const start = async () => {
        if (!id) {
          return guestCheckout(form.get("email"), form.get("passcode"));
        }
        const latest = await requireWorkspace();
        if (id !== latest.workspace.id || latest.workspace.role !== "owner")
          return { error: "owner" } as const;
        return privateCheckout(latest.user.id, id, form.get("passcode"));
      };
      const result = await start().catch((issue: unknown) => {
        reportFailure("billing.session", issue);
        return { error: "offline" } as const;
      });
      if ("url" in result && result.url) redirect(result.url);
      redirect("/checkout/dan?error=" + result.error);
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
          {!workspace &&
          (query.checkout === "returned" || query.error === "pending") ? (
            <>
              <h1>Check your Studio pass</h1>
              <p role="status">
                Stripe confirms your payment separately. If you’ve paid, you
                don’t need to pay again.
              </p>
              <p>
                Use the same email you entered at checkout to access your month
                of Studio.
              </p>
              <Link className="button" href="/login?request=1&tool=dan">
                Set up my account <ArrowUpRight size={18} />
              </Link>
              <Link className="blue" href="/login?tool=dan">
                Already have an account? Sign in
              </Link>
            </>
          ) : workspace && workspace.role !== "owner" ? (
            <>
              <h1>Choose your studio</h1>
              <p>This invitation is for a workspace you own.</p>
              <Link href="/overview" className="blue">
                Switch workspace →
              </Link>
            </>
          ) : info?.intro_payment &&
            info.plan === "STUDIO_PASS" &&
            info.status === "refunded" ? (
            <>
              <h1>Payment refunded</h1>
              <p role="status">
                This one-month pass has ended. You won’t be charged again.
              </p>
              <Link className="button" href="/billing">
                View billing →
              </Link>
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
              {workspace ? (
                <p>
                  For Dan · <strong>{workspace.name}</strong>
                </p>
              ) : (
                <p>
                  Hi Dan, you can pay now and set up your account afterward.
                </p>
              )}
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
              {!privateCheckoutEnabled() ? (
                <p role="status">{messages.offline}</p>
              ) : (
                <form action={checkout}>
                  {!workspace && (
                    <label>
                      Invited email
                      <input
                        type="email"
                        name="email"
                        required
                        maxLength={254}
                        autoComplete="email"
                        autoCapitalize="none"
                        placeholder="you@example.com"
                      />
                      <small>
                        Your Studio pass will be linked to this email.
                      </small>
                    </label>
                  )}
                  <label>
                    Invitation passcode
                    <input
                      required
                      type="password"
                      name="passcode"
                      autoComplete="off"
                      autoCapitalize="none"
                      maxLength={128}
                      placeholder="Enter your passcode"
                    />
                  </label>
                  {error && <p role="alert">{error}</p>}
                  <p className={styles.terms}>
                    Access ends automatically one month after payment. You won’t
                    be charged again. Applicable tax may be added at checkout.
                  </p>
                  <Submit resume={!!info?.intro_session} guest={!workspace} />
                </form>
              )}
              {!workspace && (
                <Link className="blue" href="/login?tool=dan">
                  Already paid? Sign in to check your pass
                </Link>
              )}
            </>
          )}
        </div>
      </section>
    </main>
  );
}
