// No cookies, secrets or redirects. Only return fixed labels, status and timing.
export async function checkSite(origin, send = fetch) {
  const url = new URL(origin);
  if (
    url.protocol !== "https:" ||
    url.origin !== origin ||
    !url.hostname.includes(".")
  )
    throw Error("Expected a bare HTTPS origin");
  async function probe(label, path, status, login = false) {
    const start = performance.now();
    let code = 0,
      ok = false,
      nonce = "";
    try {
      const response = await send(origin + path, {
        method: "GET",
        redirect: "manual",
        credentials: "omit",
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      code = response.status;
      const h = response.headers;
      await response.body?.cancel();
      ok = code === status;
      if (status !== 404)
        ok = ok && /\bno-store\b/i.test(h.get("cache-control") ?? "");
      if (login) {
        const csp = h.get("content-security-policy") ?? "";
        nonce = csp.match(/'nonce-([^']+)'/)?.[1] ?? "";
        ok =
          ok &&
          !!nonce &&
          csp.includes("'strict-dynamic'") &&
          csp.includes("frame-ancestors 'none'") &&
          !!h.get("strict-transport-security");
      }
    } catch {
      ok = false;
    }
    return {
      label,
      code,
      ok,
      nonce,
      ms: Math.round(performance.now() - start),
    };
  }
  const results = await Promise.all([
    probe("Process", "/api/health/live", 204),
    probe("Readiness", "/api/health/ready", 204),
    probe("Login security", "/login", 200, true),
    probe("Homepage", "/", 200, true),
    probe("Private checkout", "/checkout/dan", 200, true),
    probe("Owner route isolated", "/ops", 404),
    probe("Public editor", "/editor", 200, true),
    probe("Carousel Studio", "/carousel", 200, true),
    probe("Teleprompter", "/prompter", 200, true),
    probe("Privacy notice", "/privacy", 200, true),
    probe("Data requests", "/data-deletion", 200, true),
    probe(
      "Invalid recording link rejected",
      "/api/publish/media/voice/invalid.mp3",
      404,
    ),
    probe("Delivery job protected", "/api/cron/delivery", 401),
  ]);
  const repeated = await probe("Fresh login policy", "/login", 200, true);
  repeated.ok =
    repeated.ok && results[2].ok && repeated.nonce !== results[2].nonce;
  results.push(repeated);
  return results.map(({ label, code, ok, ms }) => ({ label, code, ok, ms }));
}
