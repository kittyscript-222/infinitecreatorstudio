// Loaded only into the disposable local Next server by monitor-rehearsal.
if (process.env.APP_URL !== "https://127.0.0.1:3194") throw Error("Local only");
const native = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const req = new Request(input, init);
  const url = new URL(req.url);
  if (url.hostname === "127.0.0.1") return native(req);
  const fail = () => Response.json({ error: { code: 100 } }, { status: 400 });
  if (url.origin === "https://graph.instagram.com") return fail();
  if (url.origin !== "https://graph.facebook.com")
    throw Error("External request blocked");
  const authorization = req.headers.get("authorization");
  if (url.pathname === "/v27.0/oauth/access_token") {
    const form = new URLSearchParams(await req.text());
    if (
      form.get("client_secret") !== process.env.META_APP_SECRET ||
      form.get("client_id") !== process.env.META_APP_ID ||
      form.get("redirect_uri") !== process.env.INSTAGRAM_REDIRECT_URI
    )
      return fail();
    switch (form.get("code")) {
      case "approved":
        return Response.json({ access_token: "fixture-token" });
      case "missing":
        return Response.json({ access_token: "missing-token" });
      default:
        return fail();
    }
  }
  if (
    url.pathname === "/v27.0/debug_token" &&
    authorization ===
      "Bearer " + process.env.META_APP_ID + "|" + process.env.META_APP_SECRET &&
    new URLSearchParams(await req.text()).get("input_token") === "fixture-token"
  )
    return Response.json({
      data: {
        app_id: process.env.META_APP_ID,
        is_valid: true,
        expires_at: 0,
        type: "SYSTEM_USER",
        granular_scopes: [
          {
            scope: "instagram_business_basic",
            target_ids: [process.env.FIXTURE_ACCOUNT],
          },
        ],
      },
    });
  if (
    url.pathname === "/v27.0/" + process.env.FIXTURE_ACCOUNT &&
    authorization === "Bearer fixture-token"
  )
    return Response.json({
      id: process.env.FIXTURE_ACCOUNT,
      username: "studio_fixture",
    });
  return fail();
};
