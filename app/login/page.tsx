import { track } from "@/lib/trace";
import { accessPolicy, loginOptions } from "@/lib/auth/access";
import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/lib/auth";
import { headers } from "next/headers";
import { Brand, Radar } from "../brand";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const options = loginOptions();
  const { sent: requested, error } = await searchParams;
  const sent = options.email && requested;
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
            {sent
              ? "Check your email"
              : admin
                ? "Owner sign in"
                : "Open your studio"}
          </h1>
          {sent ? (
            <>
              <p>
                Use the one-time sign-in link within 15 minutes. You can close
                this tab.
              </p>
              <Link href="/login" className="blue">
                Use a different email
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
                  Sign-in failed. Check your account and try again.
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
