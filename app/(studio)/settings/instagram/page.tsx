import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { currentAccount, remember } from "@/lib/account";

import { importHistory } from "@/lib/db/history";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { social } from "@/lib/db/social";
import { syncInsights } from "@/lib/db/health";
import { reserve } from "@/lib/db/limits";
import PermissionCheck from "./permission-check";
import {
  inspectPermissions,
  type Capability,
  type PermissionResult,
} from "@/lib/instagram-permissions";
import InboxDelivery, { type InboxResult } from "./inbox-delivery";
import {
  captions,
  config,
  openToken,
  subscribe,
  inboxSubscription,
} from "@/lib/instagram";
import { profiles } from "@/lib/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import Connect from "./connect";
import Link from "next/link";
const messages: Record<string, string> = {
  switched:
    "Your selected Instagram account changed. Review the account and try again.",
  invalid_handle:
    "Enter a valid Instagram username with up to 30 letters, numbers, periods or underscores.",
  limit:
    "You’ve reached the brand limit. Remove a profile or review your workspace plan before adding another.",
  verified:
    "Meta confirmed access to the same Instagram account. Your existing data is unchanged.",
  reconnect:
    "Access could not be confirmed. Use Connect Instagram and choose the same account again. Your saved data is still here.",
  check_limit: "Please wait ten minutes before checking access again.",
  synced: "Performance sync complete.",
  wait: "Check the expiry date or wait five minutes before syncing again.",
  connected: "Connected. Switch accounts in My studio.",
  state: "The connection expired or the workspace changed. Start again.",
  denied: "Access declined. No account was added.",
  taken:
    "This account already belongs to another studio. Disconnect it there first.",
  grant:
    "Meta declined the login code. Start a new connection and share the diagnostic number with support if this repeats.",
  token_response:
    "Meta responded without a usable access token. Check the Unified Login configuration.",
  exchange:
    "The studio could not reach Meta to complete sign-in. Start a fresh connection.",
  multiple:
    "Meta returned multiple Instagram accounts. Reconnect and share only the one professional account you want to use.",
  invalid_grant:
    "Meta could not validate the account token for this app. Reconnect with the approved test account.",
  profile:
    "Meta returned a token, but the studio couldn’t verify an Instagram professional account. Check the selected Instagram asset and permissions.",
  personal:
    "Switch to a professional Creator or Business account in Instagram settings.",
  failed:
    "Instagram could not complete the request. Check approval and reconnect.",
  empty: "No new captions found, or your sample has reached 12,000 characters.",
  imported:
    "Captions added. Review your voice samples before generating drafts.",
  conflict: "Your brand changed during import. Try again.",
};
async function accountContext(
  workspace: string,
  connection: string,
  selected?: string,
) {
  const c = await context(workspace);
  const { active, rows } = await currentAccount();
  if (
    c.role === "member" ||
    active?.id !== selected ||
    !rows.some((row) => row.id === connection)
  )
    redirect("/settings/instagram?status=switched");
  return c;
}
export default async function Instagram({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    reason?: string;
    count?: string;
    skipped?: string;
  }>;
}) {
  const s = await context(),
    id = s.id,
    connections = social(s.userId, id),
    { active, rows: all } = await currentAccount(),
    activeId = active?.id,
    rows = all.filter((row) => !active || active.id === row.id),
    inboxEnabled =
      process.env.INSTAGRAM_INBOX === "true" && s.role !== "member",
    deliveries =
      inboxEnabled && rows.length
        ? await connections.lastDeliveries(activeId)
        : [],
    pending =
      s.role !== "member" && config()
        ? await connections.pendingUntil()
        : undefined,
    { status, reason, count, skipped } = await searchParams;
  return (
    <Shell active="/settings/instagram">
      <div className="eyebrow">Setup</div>
      <h1>Connect Instagram</h1>
      <p>
        Switch handles in My studio to view each account’s inbox, pipeline and
        performance or choose where to publish. Each account can have its own{" "}
        <Link className="blue" href="/settings/design">
          brand kit
        </Link>
        . Workspace access and automations stay shared.
      </p>

      {active?.manual && (
        <section className="panel fields my-6">
          <h2>@{active.handle} · Manual</h2>
          <p>
            Export your edits and post in Instagram. Paste captions in Train
            your voice and log results in Performance. Inbox practice stays in
            Studio.
          </p>
          <Link className="blue" href="/performance?manual=1">
            Log a post →
          </Link>
          <Link className="blue" href="/reels">
            Edit a reel →
          </Link>
          <form method="post" action="/api/instagram/selection">
            <input type="hidden" name="workspace" value={id} />
            <input type="hidden" name="handle" value={active.handle} />
            <button className="secondary" name="remove" value="yes">
              Forget handle on this browser
            </button>
          </form>
        </section>
      )}
      {status &&
        Object.hasOwn(messages, status) &&
        (!(status === "connected" || status === "verified") ||
          rows.some((row) => row.expires > new Date())) && (
          <p role="status">
            {messages[status]}
            {(status === "grant" || status === "profile") &&
              typeof reason === "string" &&
              /^\d{1,10}(-\d{1,10}){1,6}$/.test(reason) &&
              " Diagnostic " + reason}
          </p>
        )}
      {(status === "history" || status === "partial") && (
        <p role="status">
          {Number(count)} new messages and comments imported.{" "}
          {status === "partial" &&
            "Some history was unavailable or exceeded the import limits."}{" "}
          <Link className="blue" href="/agents">
            Review inbox →
          </Link>
        </p>
      )}
      {status === "synced" && (
        <p>
          {Number(count)} posts synced · {Number(skipped)} skipped due to
          missing metrics.{" "}
          <Link className="blue" href="/performance">
            See results →
          </Link>
        </p>
      )}
      {rows.map(
        ({
          id: connection,
          account,
          handle,
          expires,
          problem,
          sync,
          insightsIssue,
        }) => (
          <section key={account} className="panel fields mb-5">
            <h2>@{handle}</h2>
            <p>
              {expires <= new Date() ? (
                config()?.loginConfig ? (
                  "Studio access has expired. Check whether Meta still allows access, or reconnect the same account below."
                ) : (
                  "Access expired. Choose Connect Instagram below and select this account again."
                )
              ) : (
                <>
                  Studio access until{" "}
                  <time dateTime={expires.toISOString()}>
                    {expires.toISOString().slice(0, 16).replace("T", " ")} UTC
                  </time>
                  .
                </>
              )}
            </p>
            {expires > new Date() &&
              config()?.loginConfig &&
              (inboxEnabled ||
                process.env.INSTAGRAM_INSIGHTS === "true" ||
                process.env.INSTAGRAM_PUBLISH === "true") && (
                <PermissionCheck
                  denied={insightsIssue === "permissions"}
                  action={async (): Promise<PermissionResult> => {
                    "use server";
                    return track(
                      "action.settings.instagram.permissions",
                      async () => {
                        const c = await accountContext(
                          id,
                          connection,
                          activeId,
                        );
                        const settings = config();
                        if (!settings?.loginConfig) return "unknown";
                        try {
                          if (
                            !(await reserve("instagramPermissions", connection))
                          )
                            return "limit";
                          const sealed = await social(c.userId, id).token(
                            account,
                            connection,
                          );
                          if (!sealed) return "expired";
                          const enabled: Capability[] = [];
                          if (process.env.INSTAGRAM_INSIGHTS === "true")
                            enabled.push("insights");
                          if (process.env.INSTAGRAM_INBOX === "true")
                            enabled.push("comments", "messages");
                          if (process.env.INSTAGRAM_PUBLISH === "true")
                            enabled.push("publishing");
                          return inspectPermissions(
                            settings,
                            openToken(sealed, settings.key, id + ":" + account),
                            account,
                            enabled,
                          );
                        } catch (error) {
                          reportFailure("instagram.diagnostics", error);
                          return "unknown";
                        }
                      },
                    );
                  }}
                />
              )}
            {expires <= new Date() && config()?.loginConfig && (
              <form method="post" action="/api/instagram/recheck">
                <input type="hidden" name="workspace" value={id} />
                <input type="hidden" name="connection" value={connection} />
                <input type="hidden" name="selected" value={activeId ?? ""} />
                <button>Check access with Meta</button>
              </form>
            )}
            {inboxEnabled && (
              <InboxDelivery
                key={connection}
                handle={handle}
                dm={
                  deliveries.find(
                    (d) => d.connection === connection && d.channel === "DM",
                  )?.received
                }
                comment={
                  deliveries.find(
                    (d) =>
                      d.connection === connection && d.channel === "Comment",
                  )?.received
                }
                expired={expires <= new Date()}
                action={async (form: FormData): Promise<InboxResult> => {
                  "use server";
                  return track("action.settings.instagram.inbox", async () => {
                    const c = await accountContext(id, connection, activeId);
                    const settings = config();
                    const operation = form.get("operation");
                    if (
                      !settings ||
                      process.env.INSTAGRAM_INBOX !== "true" ||
                      (operation !== "check" && operation !== "subscribe")
                    )
                      return "expired";
                    const sealed = await social(c.userId, id).token(
                      account,
                      connection,
                    );
                    if (!sealed) return "expired";
                    if (!(await reserve("instagramInbox", connection)))
                      return "limit";
                    try {
                      const token = openToken(
                        sealed,
                        settings.key,
                        id + ":" + account,
                      );
                      if (operation === "check")
                        return await inboxSubscription(
                          settings,
                          token,
                          account,
                        );
                      await subscribe(settings, token, account);
                      return "subscribed";
                    } catch (failure) {
                      reportFailure("instagram.subscription", failure);
                      return operation === "check" ? "unknown" : "failed";
                    }
                  });
                }}
              />
            )}
            {inboxEnabled && (
              <form
                className="fields"
                action={async () => {
                  "use server";
                  return track(
                    "action.settings.instagram.history",
                    async () => {
                      const c = await accountContext(id, connection, activeId);
                      const result = await importHistory(
                        c.userId,
                        id,
                        account,
                      ).catch((failure: unknown) => {
                        reportFailure("instagram.history", failure);
                        return null;
                      });
                      if (!result)
                        redirect(
                          "/settings/instagram?status=" +
                            (result === null ? "failed" : "wait"),
                        );
                      revalidatePath("/agents");
                      revalidatePath("/pipeline");
                      redirect(
                        "/settings/instagram?status=" +
                          (result.partial ? "partial" : "history") +
                          "&count=" +
                          result.count,
                      );
                    },
                  );
                }}
              >
                <p>
                  Import up to 25 messages from each of 60 recent conversations
                  and up to 50 comments per post from your last 10 posts. Only
                  text from the last 30 days is saved. Imported messages never
                  trigger replies. Opt-outs block future replies.
                </p>
                <button className="secondary" disabled={expires <= new Date()}>
                  Import recent inbox history
                </button>
              </form>
            )}
            {problem && (
              <p role="alert">
                Token renewal failed. Reconnect to restore access.
              </p>
            )}
            {process.env.INSTAGRAM_INSIGHTS === "true" && (
              <form
                action={async () => {
                  "use server";
                  return track(
                    "action.settings.instagram.insights",
                    async () => {
                      const c = await accountContext(id, connection, activeId);
                      let status = "failed";
                      try {
                        status = await syncInsights(c.userId, id, account);
                      } catch (failure) {
                        reportFailure("instagram.sync", failure);
                        status = "failed";
                      }
                      revalidatePath("/performance");
                      redirect("/settings/instagram?status=" + status);
                    },
                  );
                }}
              >
                <button disabled={expires <= new Date()}>
                  Sync performance
                </button>
                {sync && (
                  <p className="hint">
                    Last attempt {sync.toISOString().slice(0, 16)} UTC
                  </p>
                )}
              </form>
            )}
            <p>
              Import appends to your shared voice samples up to 12,000
              characters. Disconnect permanently removes this connection, its
              conversations, synced results and publishing records. It cannot
              recall a post already sent. To revoke Meta access, remove the app
              in Instagram settings. Imported samples stay until you edit them.
            </p>
            <form
              action={async () => {
                "use server";
                return track("action.settings.instagram.captions", async () => {
                  const owner = await accountContext(id, connection, activeId),
                    c = config();
                  if (!c || owner.role === "member") throw Error("Unavailable");
                  const sealed = await social(owner.userId, id).token(account);
                  if (!sealed) redirect("/settings/instagram?status=failed");
                  let text = "";
                  try {
                    text = await captions(
                      c,
                      openToken(sealed, c.key, id + ":" + account),
                    );
                  } catch (failure) {
                    reportFailure("instagram.import", failure);
                    redirect("/settings/instagram?status=failed");
                  }
                  const p = await owner.profile(),
                    existing = p.voiceSamples || "";
                  const extra = text
                    .split("\n\n")
                    .filter((t) => t && !existing.includes(t))
                    .join("\n\n");
                  const value = [existing, extra]
                    .filter(Boolean)
                    .join("\n\n")
                    .slice(0, 12000)
                    .trim();
                  if (!extra || !value || value === existing)
                    redirect("/settings/instagram?status=empty");
                  const updated = await owner.run((tx) =>
                    tx
                      .update(profiles)
                      .set({
                        voiceSamples: value,
                        revision: sql`${profiles.revision}+1`,
                      })
                      .where(
                        and(
                          eq(profiles.workspaceId, id),
                          eq(profiles.revision, p.revision),
                        ),
                      )
                      .returning({ id: profiles.id }),
                  );
                  revalidatePath("/onboarding");
                  redirect(
                    "/settings/instagram?status=" +
                      (updated.length ? "imported" : "conflict"),
                  );
                });
              }}
            >
              <button disabled={!config() || expires <= new Date()}>
                Import recent captions
              </button>
            </form>
            <form
              action={async (form) => {
                "use server";
                return track(
                  "action.settings.instagram.disconnect",
                  async () => {
                    const c = await accountContext(id, connection, activeId);
                    if (c.role === "member" || form.get("confirm") !== "on")
                      throw Error("Confirmation required");
                    await social(c.userId, id).disconnect(account, connection);
                    await remember(c.userId, id, "");
                    revalidatePath("/settings/instagram");
                  },
                );
              }}
            >
              <label>
                <input type="checkbox" required name="confirm" /> Delete this
                account’s synced data
              </label>{" "}
              <button className="secondary">Disconnect</button>
            </form>
          </section>
        ),
      )}
      {s.role !== "member" && (
        <section id="add-account" className="panel fields my-6">
          <h2>Use a personal account</h2>
          <p>
            Just enter your handle. No Meta business portfolio or password
            required. This saves a manual profile in this browser for six
            months. It gives Studio no access to Instagram. Logged results stay
            in the shared workspace even if you forget the handle.
          </p>
          <form
            method="post"
            action="/api/instagram/selection"
            className="fields"
          >
            <input type="hidden" name="workspace" value={id} />
            <label>
              Instagram username
              <input
                name="handle"
                placeholder="@yourname"
                autoCapitalize="none"
                autoComplete="off"
                required
                maxLength={31}
              />
            </label>
            <button>Add manual profile</button>
          </form>
        </section>
      )}
      <section className="panel fields my-6">
        <h2>Connect a Creator or Business account</h2>
        <p>
          Meta requires a professional account for automatic imports,
          publishing, insights and messages. This login may ask you to select a
          business portfolio. You can import up to 25 recent captions. Review
          the permissions before connecting.
          {process.env.INSTAGRAM_INBOX === "true" &&
            " This deployment requests comment and message access."}
          {process.env.INSTAGRAM_INSIGHTS === "true" &&
            " Insights access is requested for performance sync."}
          {process.env.INSTAGRAM_PUBLISH === "true" &&
            " Publishing permission is requested for queued posts."}
        </p>
        <div className="fields my-6">
          {s.role === "member" ? (
            <p>Ask a workspace admin to connect an account.</p>
          ) : config() ? (
            <Connect workspace={id} pendingUntil={pending?.getTime()} />
          ) : (
            <p>
              Automatic Instagram access is currently unavailable. You can
              import a caption export in Train your voice.
            </p>
          )}
          <Link className="blue" href="/onboarding">
            Train your voice →
          </Link>
        </div>
      </section>
    </Shell>
  );
}
