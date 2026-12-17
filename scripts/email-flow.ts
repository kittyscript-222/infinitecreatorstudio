import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Browser, Page } from "playwright-core";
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
  const username = "maker-" + randomUUID().slice(0, 12);
  const password = randomUUID();
  const endpoint = origin + "/api/auth/password";
  const request = async () => {
    await tab.goto(origin + "/login");
    await tab.getByRole("link", { name: /First time here/ }).click();
    await tab.getByLabel("Email address").fill(email.toUpperCase());
    await tab.getByRole("button", { name: "Send setup link" }).click();
    await tab
      .getByRole("heading", { name: "Check your email" })
      .waitFor({ timeout: 8000 });
    const { html, text, to } = JSON.parse(
      await readFile(resolve(dir, "mail.json"), "utf8"),
    );
    assert.equal(to, email);
    await inbox.setContent(html);
    const href = await inbox.locator("a").getAttribute("href");
    assert.ok(href);
    assert.ok(text.includes(href));
    assert.equal(await inbox.locator("code").count(), 0);
    const token = new URL(href).hash.slice(1);
    assert.match(token, /^[a-f0-9]{64}$/);
    assert.equal(href, origin + "/login?setup=1#" + token);
    return { href, token };
  };
  const submit = async (
    token: string,
    from = origin,
    secret: string = password,
  ) =>
    (
      await inbox.request.post(endpoint, {
        headers: { Origin: from },
        data: { mode: "setup", username, email, password: secret, token },
      })
    ).status();
  const login = async (page: Page, name: string, secret: string) => {
    await page.getByLabel("Username or email").fill(name);
    await page.getByLabel("Password", { exact: true }).fill(secret);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  };
  try {
    await inbox.goto(origin + "/login?sent=1");
    assert.equal(await inbox.getByLabel("Sign-in code").count(), 0);
    await inbox.getByLabel("Username or email").waitFor();
    const { href, token } = await request();
    const preview = await inbox.request.get(href);
    assert.equal(preview.status(), 200);
    assert.ok(!(await preview.text()).includes(token));
    assert.equal(await submit(token, "https://example.org"), 403);
    assert.equal(await submit(token, origin, "short"), 400);
    await inbox.goto(href);
    await inbox.getByLabel("Email address").fill(email);
    assert.equal(new URL(inbox.url()).hash, "");
    await inbox
      .getByLabel("Username", { exact: true })
      .fill(username.toUpperCase());
    await inbox.getByLabel("New password", { exact: true }).fill(password);
    await inbox.getByLabel("Confirm password").fill(password);
    await inbox.getByRole("button", { name: "Save password" }).click();
    await inbox.getByText(/Password saved/).waitFor({ timeout: 7000 });
    assert.equal(await submit(token), 401);
    assert.equal(
      await inbox.getByLabel("Username or email").inputValue(),
      username.toUpperCase(),
    );
    assert.ok(
      await inbox.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.LOGIN_SCREENSHOT)
      await inbox.screenshot({
        path: "/tmp/password-mobile.png",
        fullPage: true,
      });
    await login(inbox, username, "incorrect");
    await inbox
      .getByRole("alert")
      .filter({ hasText: /didn’t match/ })
      .waitFor({ timeout: 5000 });
    await login(inbox, username.toUpperCase(), password);
    await inbox.waitForURL(origin + "/overview", { timeout: 10000 });
    const session = (await inbox.context().cookies()).find(
      (c) => c.name === "authjs.session-token",
    );
    assert.ok(session?.httpOnly && session.sameSite === "Lax");
    const second = await request();
    const replacement = randomUUID();
    assert.equal(await submit(second.token, origin, replacement), 204);
    await inbox.goto(origin + "/overview");
    await inbox.waitForURL(origin + "/login");
    await login(inbox, username, password);
    await inbox
      .getByRole("alert")
      .filter({ hasText: /didn’t match/ })
      .waitFor({ timeout: 5000 });
    await login(inbox, email.toUpperCase(), replacement);
    await inbox.waitForURL(origin + "/overview", { timeout: 10000 });
    const expired = await request();
    await root.query(
      "update verification_tokens set expires_at=now()-interval '1 hour' where identifier=$1",
      [email],
    );
    assert.equal(await submit(expired.token), 401);
    console.log(
      "Password setup, login, reset, session invalidation, origin, replay and expiry passed",
    );
  } finally {
    await inbox.close();
    await tab.close();
    await root.query("delete from verification_tokens where identifier=$1", [
      email,
    ]);
  }
}
