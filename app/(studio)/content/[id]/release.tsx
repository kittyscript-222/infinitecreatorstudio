import { track } from "@/lib/trace";
import { currentAccount } from "@/lib/account";
import { storedUploadsDisabled, reelUploadLimit } from "@/lib/scanner";
import ReelUpload from "./upload";
import { context } from "@/lib/context";
import { queue } from "@/lib/db/releases";
import { enabled } from "@/lib/publication";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import Link from "next/link";
export default async function Release({
  brandId,
  reel,
  workspace,
  piece,
  version,
  due,
  approved,
  error,
}: {
  brandId?: string;
  reel: boolean;
  workspace: string;
  piece: string;
  version: number;
  due: Date | null;
  approved: boolean;
  error: boolean;
}) {
  const s = await context(workspace);
  if (s.role === "member") return null;
  const [current, { rows: connected, active }] = await Promise.all([
    queue(s.userId, workspace).get(piece, version),
    currentAccount(),
  ]);
  const accounts = connected.filter((a) => !brandId || a.id === brandId);
  const url = "/content/" + piece,
    releaseId = current?.id;
  async function submit(data: FormData) {
    "use server";
    return track("action.content.id.release.submit", async () => {
      const c = await context(workspace),
        q = queue(c.userId, workspace);
      const selected = z.uuid().safeParse(data.get("connection"));
      const ok =
        data.get("op") === "cancel" && releaseId
          ? await q.cancel(releaseId)
          : enabled() &&
            due &&
            selected.success &&
            data.get("consent") === "on" &&
            (await q.enqueue(piece, version, due, selected.data));
      revalidatePath(url);
      redirect(url + (ok ? "" : "?release=error"));
    });
  }
  const pending = current && ["queued", "preparing"].includes(current.status);
  return (
    <section className="panel fields">
      <div className="eyebrow">Instagram publishing</div>
      {error && (
        <p role="alert">
          Could not change the queue. Check approval, account expiry and the
          planned time.
        </p>
      )}
      {current && (
        <div>
          <strong>
            {current.status} · @
            {accounts.find((a) => a.id === current.connection)?.handle ||
              "disconnected"}
          </strong>
          <p>{current.reason || current.remote || current.due.toISOString()}</p>
        </div>
      )}
      {pending ? (
        <form action={submit}>
          <button className="secondary" name="op" value="cancel">
            Cancel publication
          </button>
        </form>
      ) : (
        (!current || ["cancelled", "failed"].includes(current.status)) &&
        (active?.manual ? (
          <p>
            Export your content and post manually to @{active.handle} in
            Instagram.
          </p>
        ) : !enabled() ? (
          <p>
            Automatic publishing is off. Export your content to post manually.
          </p>
        ) : !approved ? (
          <p>Approve this version before queuing it.</p>
        ) : !due || due <= new Date() ? (
          <Link href={"/planner?piece=" + piece}>Plan a future time →</Link>
        ) : !accounts.length ? (
          <Link href="/settings/instagram">Connect Instagram →</Link>
        ) : reel && storedUploadsDisabled() ? (
          <p>Reel uploads are disabled. Export the video and post manually.</p>
        ) : reel ? (
          <ReelUpload
            limit={reelUploadLimit()}
            key={active?.id ?? "all"}
            preferred={active?.id}
            workspace={workspace}
            piece={piece}
            version={version}
            due={due.toISOString()}
            accounts={accounts
              .filter((a) => a.expires > due)
              .map(({ id, handle }) => ({ id, handle }))}
          />
        ) : (
          <form action={submit} className="fields">
            <label>
              Publish to
              <select
                key={active?.id ?? "all"}
                name="connection"
                required
                defaultValue={
                  accounts.find((a) => a.id === active?.id && a.expires > due)
                    ?.id ?? ""
                }
              >
                <option value="">Select account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id} disabled={a.expires <= due}>
                    @{a.handle}
                  </option>
                ))}
              </select>
            </label>
            <label className="check">
              <input type="checkbox" name="consent" required />
              Publish v{version} at{" "}
              {due.toISOString().slice(0, 16).replace("T", " ")} UTC
            </label>
            <p className="hint">
              Instagram receives server-rendered JPEGs. Fonts may vary slightly
              from the browser preview. Cancellation ends when final submission
              begins.
            </p>
            <button>Queue publication</button>
          </form>
        ))
      )}
    </section>
  );
}
