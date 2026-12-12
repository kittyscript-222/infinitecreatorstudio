import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { social } from "@/lib/db/social";
import { captions, config, openToken } from "@/lib/instagram";
import { profiles } from "@/lib/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import Connect from "./connect";
import Link from "next/link";
const messages: Record<string, string> = {
  connected: "Connected. Choose an account below to import captions.",
  state: "The connection expired or the workspace changed. Start again.",
  denied: "Access declined. No account was added.",
  taken:
    "This account already belongs to another studio. Disconnect it there first.",
  personal:
    "Switch to a professional Creator or Business account in Instagram settings.",
  failed:
    "Instagram could not complete the request. Check approval and reconnect.",
  empty: "No new captions found, or your sample has reached 12,000 characters.",
  imported:
    "Captions added. Review your voice samples before generating drafts.",
  conflict: "Your brand changed during import. Try again.",
};
export default async function Instagram({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const s = await context(),
    id = s.id,
    rows = await social(s.userId, id).list(),
    { status } = await searchParams;
  return (
    <Shell active="/settings/instagram">
      <div className="eyebrow">Setup</div>
      <h1>Connect Instagram</h1>
      <p>
        Link a professional account to import up to 25 recent captions. This
        connection only requests basic profile and media access.
      </p>
      {status && Object.hasOwn(messages, status) && (
        <p role="status">{messages[status]}</p>
      )}
      <section className="panel fields my-6">
        <h2>Instagram accounts</h2>
        {s.role === "member" ? (
          <p>Ask a workspace admin to connect an account.</p>
        ) : config() ? (
          <Connect workspace={id} />
        ) : (
          <p>
            Instagram access is unavailable until the operator configures Meta.
            You can import a caption export in Train your voice.
          </p>
        )}
        <Link className="blue" href="/onboarding">
          Train your voice →
        </Link>
      </section>
      {rows.map(({ account, handle, expires }) => (
        <section key={account} className="panel fields mb-5">
          <h2>@{handle}</h2>
          <p>
            {expires <= new Date()
              ? "Expired. Reconnect to import again."
              : "Access expires " + expires.toISOString().slice(0, 10)}
          </p>
          <p>
            Import appends to your shared voice samples up to 12,000 characters.
            Disconnect removes the stored token. To revoke Meta access, remove
            the app in Instagram settings. Imported samples stay until you edit
            them.
          </p>
          <form
            action={async () => {
              "use server";
              const owner = await context(id),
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
              } catch {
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
            }}
          >
            <button disabled={!config() || expires <= new Date()}>
              Import recent captions
            </button>
          </form>
          <form
            action={async () => {
              "use server";
              const c = await context(id);
              await social(c.userId, id).disconnect(account);
              revalidatePath("/settings/instagram");
            }}
          >
            <button className="secondary">Disconnect</button>
          </form>
        </section>
      ))}
    </Shell>
  );
}
