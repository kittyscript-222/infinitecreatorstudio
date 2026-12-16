import { config } from "@/lib/instagram";

export function MetaSetup() {
  const origin = process.env.APP_URL;
  const domain =
    origin === "https://www.infinitecreatorstudio.io" ||
    origin === "https://infinitecreatorstudio-staging.vercel.app"
      ? origin
      : null;
  const unified = [
    "META_APP_ID",
    "META_LOGIN_CONFIG_ID",
    "META_APP_SECRET",
    "META_GRAPH_VERSION",
    "TOKEN_ENCRYPTION_KEY",
    "INSTAGRAM_REDIRECT_URI",
    "META_WEBHOOK_VERIFY_TOKEN",
  ];
  const missing = unified.filter((key) => !process.env[key]?.trim());
  return (
    <details className="panel fields my-5">
      <summary>Instagram · Unified Login setup</summary>
      <p>
        Use a separate Meta app for each environment so changing the Instagram
        webhook won’t interrupt the other site.
      </p>
      {domain ? (
        <dl>
          {[
            ["OAuth redirect", "/api/instagram/callback"],
            ["Instagram webhook", "/api/webhooks/instagram"],
            ["Data deletion callback", "/api/meta/data-deletion"],
          ].map(([label, path]) => (
            <div key={path} className="my-3">
              <dt>{label}</dt>
              <dd className="break-all select-all font-mono text-sm">
                {domain + path}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>
          Confirm the public studio origin in APP_URL before registering
          callbacks.
        </p>
      )}
      <p>
        {missing.length
          ? "Missing settings for Unified Login and inbox delivery · " +
            missing.join(", ")
          : config()?.loginConfig
            ? "Unified Login settings present. Check routing above before connecting a tester."
            : "Check the numeric app and configuration IDs, Graph version, encryption key and exact redirect URL."}
      </p>
      <ol className="list-decimal pl-5 space-y-2">
        <li>
          In Meta, configure Instagram assets for Unified Login. Include
          Insights, messages and comments for testing. Save the app credentials
          in this deployment’s secret store and redeploy.
        </li>
        <li>
          Verify the webhook with this environment’s verification token.
          Subscribe to messages and comments. Enable INSTAGRAM_INBOX and
          INSTAGRAM_INSIGHTS for testing. Keep sending, publishing and
          automations off.
        </li>
        <li>
          Connect a professional tester account from Instagram settings. Check
          permissions, subscribe the inbox and confirm both live deliveries and
          ranked results in Performance before requesting public access.
        </li>
      </ol>
    </details>
  );
}
