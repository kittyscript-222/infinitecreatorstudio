import { writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import Resend from "next-auth/providers/resend";

export function emailProvider(origin: string, local: boolean) {
  return Resend({
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.EMAIL_FROM,
    maxAge: 900,
    generateVerificationToken: () => randomBytes(16).toString("hex"),
    async sendVerificationRequest({ identifier, token, provider }) {
      // The fragment stays in the browser. Inbox previews cannot redeem it.
      const url = new URL("/login?confirm=1", origin);
      url.hash = token;
      if (local) return writeFile(".local/mail", url.href, { mode: 0o600 });
      const title = "Sign in to Infinite Creator Studio";
      const notice =
        "This link and code work once and expire in 15 minutes. Never share them. If you didn’t request this email, you can ignore it.";
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: `Bearer ${provider.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: provider.from,
          to: identifier,
          subject: `Sign in to ${url.host}`,
          text: `${title}\n${url.href}\n\nOr paste this code on ${url.host}\n${token}\n\n${notice}`,
          html: `<div style="max-width:460px;margin:auto;font:16px/1.55 Arial,sans-serif;color:#202635">
            <h1 style="font-size:24px">${title}</h1>
            <p><a href="${url.href}" style="display:inline-block;padding:12px 24px;background:#3456df;color:white;text-decoration:none;border-radius:8px">Continue to ${url.host}</a></p>
            <p>Or paste this code in the tab where you requested the email.</p>
            <code style="overflow-wrap:anywhere;font-size:14px">${token}</code>
            <p style="color:#586580;font-size:14px">${notice}</p></div>`,
        }),
      });
      if (!response.ok) throw Error("Sign-in email delivery failed");
    },
  });
}
