import { writeFile } from "node:fs/promises";
import { issuePasswordLink } from "./password";

export function setupUrl(origin: string, invitation = false) {
  const url = new URL("/login?setup=1", origin);
  if (invitation) url.searchParams.set("tool", "dan");
  return url;
}

export async function sendPasswordLink(
  origin: string,
  email: string,
  local: boolean,
  invitation = false,
) {
  const url = setupUrl(origin, invitation);
  // Fragments stay out of access logs and link preview requests.
  url.hash = await issuePasswordLink(url.host, email);
  if (local) return writeFile(".local/mail", url.href, { mode: 0o600 });
  const title = "Set your Infinite Creator Studio password";
  const notice =
    "This link works once and expires in 15 minutes. Saving a password signs out all devices. If you didn’t request this, ignore this email.";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: email,
      subject: title,
      text: [title, url.href, notice].join("\n\n"),
      html: `<div style="max-width:460px;margin:auto;font:16px/1.55 Arial,sans-serif;color:#202635">
        <h1 style="font-size:24px">${title}</h1>
        <p><a href="${url.href.replaceAll("&", "&amp;")}" style="display:inline-block;padding:12px 24px;background:#3456df;color:white;text-decoration:none;border-radius:8px">Set username and password</a></p>
        <p style="color:#586580;font-size:14px">${notice}</p></div>`,
    }),
  });
  if (!response.ok) throw Error("Password email delivery failed");
}
