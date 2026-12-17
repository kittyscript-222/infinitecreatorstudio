import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Browser } from "playwright-core";
import type { Client } from "pg";

export async function emailFlow(
  browser: Browser,
  origin: string,
  dir: string,
  email: string,
  root: Client,
) {
  const tab = await browser.newPage();
  const inbox = await browser.newPage({
    viewport: { width: 360, height: 800 },
  });
  const request = async () => {
    await tab.goto(origin + "/login");
    await tab.getByLabel("Email address").fill(email.toUpperCase());
    await tab.getByRole("button", { name: "Email me a link" }).click();
    await tab.getByRole("heading", { name: "Check your email" }).waitFor();
    const { html, text, to } = JSON.parse(
      await readFile(resolve(dir, "mail.json"), "utf8"),
    );
    assert.equal(to, email);
    await inbox.setContent(html);
    const href = await inbox.locator("a").getAttribute("href");
    const code = await inbox.locator("code").innerText();
    assert.match(code, /^[a-f0-9]{32}$/);
    assert.equal(href, origin + "/login?confirm=1#" + code);
    assert.ok(text.includes(href));
    return { href, code };
  };
  try {
    const { href, code } = await request();
    const preview = await inbox.request.get(href);
    assert.equal(preview.status(), 200);
    assert.ok(!(await preview.text()).includes(code));
    const submit = (value: string, from = origin) =>
      inbox.request.post(origin + "/api/auth/confirm", {
        headers: { Origin: from, "Content-Type": "application/octet-stream" },
        data: value,
      });
    assert.equal((await submit(code, "https://example.org")).status(), 403);
    assert.equal((await submit(code + "0")).status(), 400);
    const legacy = await inbox.request.get(
      origin + "/api/auth/callback/resend?token=" + code,
      { maxRedirects: 0 },
    );
    assert.equal(legacy.status(), 303);
    await inbox.goto(href);
    const button = inbox.getByRole("button", { name: "Continue to studio" });
    await button.waitFor();
    assert.equal(new URL(inbox.url()).hash, "");
    assert.equal(await inbox.getByLabel("Sign-in code").count(), 0);
    await button.click();
    await inbox.waitForURL(origin + "/overview");
    assert.equal((await submit(code)).status(), 401);

    const next = await request();
    await tab.getByLabel("Sign-in code").fill(next.code);
    await tab.getByRole("button", { name: "Continue to studio" }).click();
    await tab.waitForURL(origin + "/overview");

    const expired = await request();
    await root.query(
      "update verification_tokens set expires_at=now()-interval '1 hour' where identifier=$1",
      [email],
    );
    await inbox.goto(expired.href.split("#")[0]);
    await inbox.getByText(/link is incomplete/).waitFor();
    await inbox.getByLabel("Sign-in code").fill(expired.code);
    await button.click();
    await inbox
      .getByRole("alert")
      .filter({ hasText: /expired/ })
      .waitFor();
    console.log(
      "Email preview, independent browser, code entry, origin checks, replay and expiry passed",
    );
  } finally {
    await inbox.close();
    await tab.close();
    await root.query("delete from verification_tokens where identifier=$1", [
      email,
    ]);
  }
}
