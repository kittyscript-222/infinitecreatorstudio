import { track } from "@/lib/trace";
import { accessPolicy, loginOptions } from "@/lib/auth/access";
import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/lib/auth";
import { headers } from "next/headers";
import { Brand, Radar } from "../brand";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { ConfirmEmail } from "./confirm";
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string; confirm?: string }>;
}) {
  const options = loginOptions();
  const { sent: requested, error, confirm } = await searchParams;
  const fromLink = options.email && confirm === "1";
  const sent = options.email && !!requested;
  const invite = accessPolicy().mode === "invite";
  const admin = (await headers()).get("host") === process.env.ADMIN_HOST;
  return (
    <main className="login">
      <Radar />
      <section>
        <div className="dark">
          <Brand />
        </div>
        <div className="panel">
          <div className="eyebrow blue">
            {admin ? "Owner portal" : "Creator workspace"}
          </div>
          <h1>
            {fromLink
              ? "Confirm sign-in"
              : sent
                ? "Check your email"
                : admin
                  ? "Owner sign in"
                  : "Open your studio"}
          </h1>
          {sent || fromLink ? (
            <>
              {!fromLink && (
                <p>
                  Open the link in your email or paste the code below. Both
                  expire in 15 minutes and work once.
                </p>
              )}
              <ConfirmEmail admin={admin} fromLink={fromLink} />
              <Link href="/login" className="blue">
                Request a new link or change email
              </Link>
            </>
          ) : (
            <>
              <p>
                {admin
                  ? "Only the platform owner can manage customers."
                  : invite
                    ? "Hosted workspaces are invitation only. Use the address on your invitation."
                    : !options.email
                      ? options.google
                        ? "Sign in with your Google account."
                        : "Sign-in is temporarily unavailable."
                      : "Sign in or create a workspace with a secure email link."}
              </p>
              {error && (
                <p role="alert">
                  {error === "Verification"
                    ? "This sign-in link is invalid, expired or already used. Request a new email."
                    : error === "delivery"
                      ? "We couldn’t send the sign-in email. Please try again in a moment."
                      : error === "AccessDenied"
                        ? "We couldn’t confirm access for this account. Check the address you used."
                        : "We couldn’t complete sign-in. Please try again."}
                </p>
              )}
              {options.email && (
                <form
                  action={async (data) => {
                    "use server";
                    return track("action.login.email", async () => {
                      try {
                        await signIn("resend", {
                          email: data.get("email"),
                          redirect: false,
                          redirectTo: admin ? "/ops" : "/overview",
                        });
                      } catch (err) {
                        if (err instanceof AuthError) {
                          if (err.type === "AccessDenied")
                            redirect("/login?sent=1");
                          redirect("/login?error=delivery");
                        }
                        throw err;
                      }
                      redirect("/login?sent=1");
                    });
                  }}
                >
                  <label>
                    Email address
                    <input
                      required
                      autoComplete="email"
                      name="email"
                      type="email"
                      placeholder="you@example.com"
                      maxLength={254}
                    />
                  </label>
                  <button>
                    Email me a link <ArrowRight size={18} />
                  </button>
                </form>
              )}
              {options.google && (
                <form
                  action={async () => {
                    "use server";
                    return track("action.login.google", async () => {
                      await signIn("google", {
                        redirectTo: admin ? "/ops" : "/overview",
                      });
                    });
                  }}
                >
                  <button className={options.email ? "secondary" : undefined}>
                    Continue with Google
                  </button>
                </form>
              )}
              {!admin && (
                <>
                  <a className="blue" href="/editor">
                    Use the free editor without signing in →
                  </a>
                  <p>
                    <Link href="/terms">Terms</Link> ·{" "}
                    <Link href="/privacy">Privacy</Link> ·{" "}
                    <Link href="/">Home</Link>
                  </p>
                </>
              )}
            </>
          )}
        </div>
      </section>
    </main>
  );
}
