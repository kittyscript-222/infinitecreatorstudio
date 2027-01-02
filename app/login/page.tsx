import { track } from "@/lib/trace";
import { loginOptions } from "@/lib/auth/access";
import { signIn } from "@/lib/auth";
import { headers } from "next/headers";
import { Brand, Radar } from "../brand";
import Link from "next/link";
import { PasswordForm } from "./password";
import "./login.css";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{
    tool?: string;
    request?: string;
    setup?: string;
    error?: string;
    sent?: string;
    confirm?: string;
  }>;
}) {
  const options = loginOptions();
  const query = await searchParams;
  const setup = query.setup === "1";
  const request = !setup && query.request === "1";
  const admin = (await headers()).get("host") === process.env.ADMIN_HOST;
  const tool = query.tool;
  const destination = admin
    ? "/ops"
    : tool === "dan"
      ? "/checkout/dan"
      : "/overview";
  const invite = destination === "/checkout/dan";
  const back = invite ? "/login?tool=dan" : "/login";
  const googleSetup = !options.email && options.google;
  const mode = setup ? "setup" : request ? "request" : "login";
  return (
    <main className="login">
      <Radar />
      <section>
        <div className="dark">
          <Brand />
        </div>
        <div className="panel">
          <div className="eyebrow blue">
            {admin
              ? "Owner portal"
              : invite
                ? "Private Studio invitation"
                : "Creator workspace"}
          </div>
          {invite && mode === "login" && (
            <p>
              Use the email invited to Studio. After sign-in, you’ll return to
              your $1 one-month pass.
            </p>
          )}
          {query.error && (
            <p role="alert">
              We couldn’t complete sign-in. Check your account and try again.
            </p>
          )}
          {(query.sent || query.confirm) && (
            <p>
              Sign-in now uses a password.{" "}
              <Link
                className="blue"
                href={invite ? "/login?request=1&tool=dan" : "/login?request=1"}
              >
                Set yours here
              </Link>
              .
            </p>
          )}
          {mode === "login" || options.email || (setup && googleSetup) ? (
            <PasswordForm
              key={mode}
              mode={mode}
              admin={admin}
              destination={destination}
              googleSetup={googleSetup}
            />
          ) : (
            <>
              <h1>Set or reset password</h1>
              <p>
                {googleSetup
                  ? "Verify your account with Google, then choose your username and password within 10 minutes."
                  : "Password setup is temporarily unavailable. Please try again later."}
              </p>
            </>
          )}
          {options.google && !setup && (!request || googleSetup) && (
            <form
              action={async () => {
                "use server";
                return track("action.login.google", async () => {
                  await signIn("google", {
                    redirectTo: request
                      ? invite
                        ? "/login?setup=1&tool=dan"
                        : "/login?setup=1"
                      : destination,
                  });
                });
              }}
            >
              <button className="secondary">Continue with Google</button>
            </form>
          )}
          {request || (setup && !googleSetup && !options.email) ? (
            <Link className="blue" href={back}>
              ← Back to sign in
            </Link>
          ) : (
            !admin &&
            mode === "login" && (
              <>
                {invite ? (
                  <Link className="blue" href="/checkout/dan">
                    ← Back to your invitation
                  </Link>
                ) : (
                  <Link className="blue" href="/#waitlist">
                    Need a Studio account? Join the waitlist →
                  </Link>
                )}
                <p>
                  <Link href="/terms">Terms</Link> ·{" "}
                  <Link href="/privacy">Privacy</Link> ·{" "}
                  <Link href="/">Home</Link>
                </p>
              </>
            )
          )}
        </div>
      </section>
    </main>
  );
}
