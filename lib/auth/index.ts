import { reportFailure } from "../failures";
import { loginOptions } from "./access";
import { cache } from "react";
import NextAuth from "next-auth";
import { sessionSeconds } from "./password";
import Google from "next-auth/providers/google";
import { headers, cookies } from "next/headers";
import { redirect } from "next/navigation";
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
  const { google } = loginOptions();
  return {
    trustHost: true,
    adapter: adapter(host),
    session: {
      strategy: "database",
      maxAge: sessionSeconds(admin),
      // Only verified Google OAuth goes through this session factory.
      generateSessionToken: () => "google." + crypto.randomUUID(),
    },
    providers: google ? [Google] : [],
    pages: { signIn: "/login", error: "/login" },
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
      async signIn({ user, account, profile }) {
        if (
          account?.provider !== "google" ||
          !z.email().max(254).safeParse(user.email).success ||
          !verifiedGoogleIdentity(
            user.email,
            account.providerAccountId,
            profile,
          )
        )
          return false;
        return mayLogin(user.email!, admin, false);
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
        const type = "type" in e ? e.type : e.name;
        reportFailure(
          type === "Verification"
            ? "auth.link"
            : type === "AccessDenied"
              ? "auth.denied"
              : type === "AdapterError"
                ? "auth.database"
                : "auth.login",
          e,
        );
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
