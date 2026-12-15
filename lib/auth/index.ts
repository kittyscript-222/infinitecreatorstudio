import { reportFailure } from "../failures";
import { loginOptions } from "./access";
import { cache } from "react";
import NextAuth from "next-auth";
import Resend from "next-auth/providers/resend";
import Google from "next-auth/providers/google";
import { headers, cookies } from "next/headers";
import { redirect } from "next/navigation";
import { writeFile } from "node:fs/promises";
import {
  adapter,
  mayLogin,
  verifiedGoogleIdentity,
  recordGoogleVerification,
} from "./adapter";
import { studios } from "../db/scoped";
import { z } from "zod";
export const { handlers, auth, signIn, signOut } = NextAuth(async (req) => {
  const host = (req?.headers ?? (await headers())).get("host") ?? "";
  const url = new URL(process.env.APP_URL!);
  const admin = host === process.env.ADMIN_HOST;
  if (!host || (!admin && host !== url.host)) throw Error("Unknown host");
  const { local, email, google } = loginOptions();
  const sender = Resend({
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.EMAIL_FROM,
    maxAge: 900,
    ...(local
      ? {
          async sendVerificationRequest({ url }: { url: string }) {
            await writeFile(".local/mail", url, { mode: 0o600 });
          },
        }
      : {}),
  });
  return {
    trustHost: true,
    adapter: adapter(host),
    session: { strategy: "database", maxAge: admin ? 3600 : 2592000 },
    providers: [...(email ? [sender] : []), ...(google ? [Google] : [])],
    pages: {
      signIn: "/login",
      verifyRequest: "/login?sent=1",
      error: "/login",
    },
    events: {
      async signIn({ user, account, profile }) {
        if (account?.provider === "google" && user.id)
          await recordGoogleVerification(
            user.id,
            account.providerAccountId,
            profile,
          );
      },
    },
    callbacks: {
      async signIn({ user, email, account, profile }) {
        if (
          account?.provider === "resend" &&
          !local &&
          (!process.env.RESEND_API_KEY ||
            !process.env.EMAIL_FROM ||
            process.env.EMAIL_DOMAIN_VERIFIED !== "true")
        )
          return false;
        if (
          !z.email().max(254).safeParse(user.email).success ||
          (account?.provider === "google" &&
            !verifiedGoogleIdentity(
              user.email,
              account.providerAccountId,
              profile,
            ))
        )
          return false;
        return mayLogin(user.email!, admin, !!email?.verificationRequest);
      },
      session({ session, user }) {
        return {
          expires: session.expires,
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            image: user.image,
          },
        };
      },
      redirect({ url: dest }) {
        const origin = url.protocol + "//" + host;
        const target = new URL(dest, origin);
        return target.origin === origin ? target.href : origin;
      },
    },
    logger: {
      error(e) {
        reportFailure("auth.login", e);
      },
    },
  };
});
export async function requireSession() {
  const user = (await auth())?.user;
  if (!user?.id) redirect("/login");
  return { ...user, id: user.id };
}
// React memoizes only within this render. Actions still validate the selected workspace.
export const requireWorkspace = cache(async function requireWorkspace() {
  const user = await requireSession(),
    list = await studios(user.id),
    selected = (await cookies()).get("studio")?.value;
  const workspace = list.find((w) => w.id === selected) ?? list[0];
  if (!workspace) throw Error("No workspace access");
  return { user, list, workspace };
});
