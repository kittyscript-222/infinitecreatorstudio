import { MetaSetup } from "./meta-setup";
import { launchReport } from "@/lib/launch-report";
import { support } from "@/lib/db/feedback";
import FeedbackDesk from "./feedback-desk";
import { track } from "@/lib/trace";
import { workerStatus } from "@/lib/db/worker";
import { readiness } from "@/lib/readiness";
import Partners from "./partners";
import { deliveryReady } from "@/lib/commerce/mail";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { customers } from "@/lib/db/ops";
import { Brand } from "../brand";
import { Logout } from "../shell";
import { z } from "zod";
async function checkHost() {
  const host = (await headers()).get("host");
  if (!host || host !== process.env.ADMIN_HOST) notFound();
  return host;
}
async function change(data: FormData) {
  "use server";
  return track("action.ops.change", async () => {
    const host = await checkHost(),
      user = await requireSession();
    await customers(user.id, host, "", 0, {
      id: z.uuid().parse(data.get("id")),
      disabled:
        z.enum(["suspend", "restore"]).parse(data.get("operation")) ===
        "suspend",
    });
    revalidatePath("/ops");
  });
}
export default async function Ops({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    p?: string;
    affiliates?: string;
    code?: string;
    status?: string;
    directory?: string;
    pending?: string;
    feedback?: string;
    launch?: string;
  }>;
}) {
  const host = await checkHost(),
    user = await requireSession(),
    params = await searchParams;
  if (params.affiliates !== undefined)
    return (
      <main className="ops">
        <div className="row">
          <Link href="/ops">← Customers</Link>
          <Logout />
        </div>
        <Partners actor={user.id} host={host} params={params} />
      </main>
    );
  if (params.feedback !== undefined) {
    const fp = z.coerce
      .number()
      .int()
      .min(0)
      .max(100000)
      .catch(0)
      .parse(params.feedback);
    return (
      <main className="ops">
        <div className="row">
          <Link href="/ops">← Customers</Link>
          <Logout />
        </div>
        <h1>Feedback center</h1>
        <FeedbackDesk
          key={fp}
          page={fp}
          data={await support(user.id, host).queue(fp)}
        />
      </main>
    );
  }
  const search = String(params.q ?? "")
      .trim()
      .slice(0, 254),
    page = z.coerce.number().int().min(0).max(100000).catch(0).parse(params.p);
  const { rows, total, paused, more } = await customers(
    user.id,
    host,
    search,
    page,
  );
  const workers = await workerStatus();
  const launch =
    params.launch === "1" ? await launchReport(true, workers) : null;
  const url = (i: number) => "/ops?q=" + encodeURIComponent(search) + "&p=" + i;
  return (
    <>
      <header className="dark flex items-center justify-between p-4">
        <Brand />
        <Logout />
      </header>
      <main className="ops">
        <div className="eyebrow blue">Owner portal · Audited access</div>
        <h1>Customers</h1>
        <div className="actions-inline">
          <Link prefetch={false} href="/ops?affiliates=0">
            Affiliate program →
          </Link>
          <Link prefetch={false} href="/ops?feedback=0">
            Feedback center →
          </Link>
        </div>
        <details open={!!launch} className="panel fields my-5">
          <summary>Public launch checks</summary>
          <p>
            Check database permissions, file scanning, live prices, job health
            and provider routes. Verify event delivery, Stripe account scope and
            Meta approval separately. Sending-only keys may require manual
            verification.
          </p>
          <form action="/ops" method="get">
            <button name="launch" value="1">
              Run read-only checks →
            </button>
          </form>
          {launch && (
            <>
              <p role="status">
                {launch.filter((c) => c.ok).length} of {launch.length} checks
                passed ·{" "}
                {new Date().toISOString().slice(0, 16).replace("T", " ")} UTC
              </p>
              {[...launch]
                .sort((a, b) => Number(a.ok) - Number(b.ok))
                .map((c) => (
                  <div className="row" key={c.label}>
                    <span>{c.label}</span>
                    <strong className={c.ok ? "blue" : ""}>
                      {c.ok ? "Passed" : "Needs attention"}
                    </strong>
                  </div>
                ))}
            </>
          )}
        </details>
        <MetaSetup />
        <details className="panel fields my-5">
          <summary>Launch configuration</summary>
          <p>
            These checks inspect server settings only. Verify permissions, DNS
            and provider delivery in staging before launch.
          </p>
          {readiness().map((c) => (
            <div className="row" key={c.label}>
              <span>{c.label}</span>
              <strong className={c.ok ? "blue" : ""}>
                {c.ok ? "Configured" : "Check setup"}
              </strong>
            </div>
          ))}
        </details>
        <details className="panel fields my-5">
          <summary>Background jobs</summary>
          <p>
            Last recorded run for each task in the built-in scheduler. Times are
            UTC. Refresh to update.
          </p>
          {!workers.length && <p>No scheduled runs recorded.</p>}
          {workers.map((w) => (
            <div className="row" key={w.task}>
              <strong>{w.task}</strong>
              <span>
                {w.started.toISOString().slice(0, 16).replace("T", " ")}
              </span>
              <span>
                {w.status} · {w.failures} consecutive failures
              </span>
            </div>
          ))}
        </details>

        {!deliveryReady() && (
          <p role="status">
            Store receipts and subscriber emails are disabled. Verify the sender
            domain and configure delivery.
          </p>
        )}
        <div className="row">
          <p>
            {total} matching {total === 1 ? "account" : "accounts"} · {paused}{" "}
            suspended
          </p>
          <form className="flex gap-2" action="/ops">
            <input
              type="search"
              aria-label="Search customers by email"
              name="q"
              defaultValue={search}
              placeholder="Search by email"
            />
            <button>Search</button>
          </form>
        </div>
        <hr />
        <p>
          Suspending a customer signs them out everywhere and blocks new
          sessions. Their data stays intact.
        </p>
        {rows.map((u) => (
          <section className="row customer" key={u.id}>
            <div>
              <h3>{u.email}</h3>
              <p>
                Joined {u.created.toISOString().slice(0, 10)} · Last login{" "}
                {u.last?.toISOString().slice(0, 10) ?? "—"}
              </p>
            </div>
            <span>{u.disabled ? "Suspended" : "Active"}</span>
            <details key={String(u.disabled)}>
              <summary>{u.disabled ? "Restore" : "Suspend"}</summary>
              <form action={change}>
                <input type="hidden" name="id" value={u.id} />
                <input
                  type="hidden"
                  name="operation"
                  value={u.disabled ? "restore" : "suspend"}
                />
                <button type="submit">
                  Confirm {u.disabled ? "restore" : "suspension"}
                </button>
              </form>
            </details>
          </section>
        ))}
        {!rows.length && <div className="empty">No matching customers.</div>}
        <nav className="row blue">
          {page > 0 && <Link href={url(page - 1)}>Previous</Link>}
          {more && <Link href={url(page + 1)}>Next</Link>}
        </nav>
      </main>
    </>
  );
}
