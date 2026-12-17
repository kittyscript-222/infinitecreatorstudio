import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { validHost } from "./hostname";

type Env = Record<string, string | undefined>;
export const remoteLimit = 4_000_000;
export const route = "/v1/scan";
export const skew = 30_000;
export const digest = (data: Buffer) =>
  createHash("sha256").update(data).digest("hex");
export const sign = (
  key: string,
  purpose: "request" | "clean",
  ticket: string,
) =>
  createHmac("sha256", key)
    .update("studio-scan-v1:" + purpose + ":" + ticket)
    .digest("hex");
export function matches(value: string | undefined, expected: string) {
  return (
    !!value &&
    /^[a-f0-9]{64}$/.test(value) &&
    timingSafeEqual(Buffer.from(value), Buffer.from(expected))
  );
}
export function scanKey(env: Env) {
  const key = env.SCANNER_SECRET;
  if (
    !key ||
    !/^([a-f0-9]{64}|[A-Za-z0-9_-]{43})$/.test(key) ||
    new Set(key).size < 8
  )
    return;
  if (
    Object.entries(env).some(
      ([name, value]) =>
        name !== "SCANNER_SECRET" &&
        /(KEY|SECRET|TOKEN|PASSWORD)$/.test(name) &&
        value === key,
    )
  )
    return;
  return key;
}
export function remoteScanner(env: Env) {
  const key = scanKey(env);
  if (env.STORED_UPLOADS !== "remote" || !key || !env.SCANNER_ORIGIN) return;
  try {
    const u = new URL(env.SCANNER_ORIGIN);
    if (
      u.protocol !== "https:" ||
      u.port ||
      !validHost(u.hostname) ||
      u.origin !== env.SCANNER_ORIGIN ||
      u.origin === env.APP_URL ||
      u.host === env.ADMIN_HOST
    )
      return;
    return { url: u.origin + route, key };
  } catch {
    return;
  }
}

// A positive response is bound to this exact file and this one request.
export async function scanRemote(
  config: NonNullable<ReturnType<typeof remoteScanner>>,
  data?: Buffer,
  send: typeof fetch = fetch,
) {
  const size = data?.length ?? 0;
  if ((data && !size) || size > remoteLimit) return false;
  const ticket = [
    Date.now(),
    randomBytes(16).toString("hex"),
    size,
    digest(data ?? Buffer.alloc(0)),
  ].join(".");
  const res = await send(config.url, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(data ? 20_000 : 4500),
    headers: {
      "Content-Type": "application/octet-stream",
      "x-scan-ticket": ticket,
      "x-scan-signature": sign(config.key, "request", ticket),
    },
    body: data ? new Uint8Array(data) : undefined,
  });
  await res.body?.cancel();
  return (
    res.status === 204 &&
    matches(
      res.headers.get("x-scan-proof") ?? undefined,
      sign(config.key, "clean", ticket),
    )
  );
}
