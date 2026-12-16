import { journey } from "@/lib/commerce/letters";
import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import StudioEmpty from "@/app/studio-empty";
import { storedUploadsDisabled } from "@/lib/scanner";
import { domains } from "@/lib/commerce/domains";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { store, money } from "@/lib/commerce/store";
import { stripe, onboarding, canSell } from "@/lib/commerce/payments";
import { deliveryReady, campaignReady } from "@/lib/commerce/mail";
import { redirect } from "next/navigation";
import Link from "next/link";
import Editor from "./editor";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const s = await context(),
    id = s.id;
  if (s.role === "member") redirect("/overview");
  const db = store(s.userId, id);
  const [{ page, products }, offers, orders, { result }] = await Promise.all([
    db.read(),
    s.offers(),
    db.orders(),
    searchParams,
  ]);
  const domain =
    page && s.role === "owner" ? await domains(s.userId, id).read() : undefined;
  const target = process.env.STOREFRONT_CNAME;
  async function manage(f: FormData) {
    "use server";
    return track("action.store.manage", async () => {
      const c = await context(id);
      if (c.role !== "owner") redirect("/overview");
      const d = domains(c.userId, id);
      const ok = await (
        f.has("verify")
          ? d.verify()
          : f.has("remove")
            ? d.remove(String(f.get("remove")))
            : d.add(String(f.get("hostname")))
      ).catch((failure: unknown) => {
        reportFailure("store.domain", failure);
        return false;
      });
      redirect("/store?result=" + (ok ? "saved" : "dns") + "#domain");
    });
  }
  const rev = page?.revision || 0;
  async function save(f: FormData) {
    "use server";
    return track("action.store.save", async () => {
      const c = await context(id);
      const ok = await store(c.userId, id)
        .save(
          {
            ...Object.fromEntries(f),
            published: f.has("published"),
            optin: f.has("optin"),
            welcome: f.getAll("welcome"),
            journey: {
              intro: f.get("intro"),
              signupTag: f.get("signupTag"),
              headline: f.get("joinTitle"),
              branches: [1, 2].map((i) => ({
                tag: f.get("tag" + i),
                subject: f.get("subject" + i),
                message: f.get("body" + i),
              })),
              subjects: f.getAll("stepSubject"),
              days: [0, ...f.getAll("stepDay")],
              gift: f.get("gift"),
            },
          },
          rev,
        )
        .catch((failure: unknown) => {
          reportFailure("store.save", failure);
          return false;
        });
      redirect("/store?result=" + (ok ? "saved" : "error"));
    });
  }
  async function change(f: FormData) {
    "use server";
    return track("action.store.change", async () => {
      const c = await context(id),
        db = store(c.userId, id);
      if (c.role === "member") redirect("/overview");
      if (f.has("revoke")) {
        await db.revoke(String(f.get("revoke")));
        redirect("/store?result=saved");
      }
      const file = f.get("pdf");
      const ok = await db
        .file(
          String(f.get("offer")),
          f.has("remove") ? undefined : (file as File),
        )
        .catch((failure: unknown) => {
          reportFailure("store.file", failure);
          return false;
        });
      redirect("/store?result=" + (ok ? "saved" : "error"));
    });
  }
  async function connect() {
    "use server";
    return track("action.store.connect", async () => {
      const c = await context(id);
      const url = await onboarding(c.userId, id).catch((failure: unknown) => {
        reportFailure("store.onboarding", failure);
        return null;
      });
      redirect(url || "/store?result=error");
    });
  }
  return (
    <Shell active="/store">
      <div className="eyebrow">04 · Convert</div>
      <h1>Your storefront</h1>
      <div className="row mb-6">
        <p>Set up your page and sell PDFs from your offer catalog.</p>
        {page?.published && (
          <Link className="button secondary" href={"/s/" + page.handle}>
            View storefront ↗
          </Link>
        )}
      </div>
      {page?.published && page.optin && (
        <p className="inset">
          Signup page ·{" "}
          <Link
            className="blue break-all"
            href={"/s/" + page.handle + "?newsletter=1"}
          >
            {process.env.APP_URL}/s/{page.handle}?newsletter=1
          </Link>
        </p>
      )}
      {result === "saved" && <p role="status">Changes saved.</p>}
      {result === "error" && (
        <p role="alert">
          Could not save. Check your page name, follow-up days, alternate
          message tags, file size, scanner availability or account setup and
          reload before trying again.
        </p>
      )}
      {!campaignReady(id) && (
        <p role="status" className="inset">
          Welcome emails are paused. Signup forms with a welcome sequence stay
          closed until email setup is complete.{" "}
          <Link className="blue" href="/audience/campaigns">
            Review email setup →
          </Link>
        </p>
      )}
      <Editor
        key={rev}
        initial={{
          name: page?.name || "",
          handle: page?.handle || "",
          headline: page?.headline || "",
          bio: page?.bio || "",
          theme: page?.theme || "Porcelain",
          published: !!page?.published,
          optin: !!page?.optin,
          welcome: page?.welcome || [],
          journey: journey.parse(page?.journey ?? {}),
        }}
        products={products}
        save={save}
      />
      <section className="panel fields mt-6">
        <h2>Payments and delivery</h2>
        <p>
          {page?.ready && canSell()
            ? "Stripe is ready."
            : "Checkout is off until Stripe onboarding and receipt delivery are ready."}{" "}
          {!deliveryReady() &&
            "Email is disabled. A verified sending domain is required."}
        </p>
        {s.role === "owner" && !page?.ready && (
          <form action={connect}>
            <button disabled={!stripe() || !page}>Connect Stripe</button>
          </form>
        )}
        <div className="row">
          <h2>Digital products</h2>
          <Link className="blue" href="/offers">
            Manage offers →
          </Link>
        </div>
        {storedUploadsDisabled() ? (
          <p>PDF uploads are disabled on this deployment.</p>
        ) : (
          <p>
            Attach a PDF up to 750 KB to list a paid offer. The offer
            description and price appear publicly. Replacing a file preserves
            previous orders.
          </p>
        )}
        {!offers.some((o) => o.price > 0) && (
          <StudioEmpty
            compact
            icon="store"
            title="List your first download"
            actions={
              <Link className="blue" href="/offers">
                Set up a paid offer →
              </Link>
            }
          >
            Set a price in Offers, then return here to attach your PDF.
          </StudioEmpty>
        )}
        {offers
          .filter((o) => o.price > 0)
          .map((o) => {
            const product = products.find((p) => p.id === o.id);
            return (
              <form key={o.id} action={change} className="inset fields">
                <input name="offer" type="hidden" value={o.id} />
                <div className="row">
                  <strong>
                    {o.name} · {money(o.price, o.currency)}
                  </strong>
                  {product && (
                    <button className="secondary" name="remove" formNoValidate>
                      Unlist
                    </button>
                  )}
                </div>
                {product && <div>Listed · {product.filename}</div>}
                {!storedUploadsDisabled() && (
                  <>
                    <input
                      required
                      type="file"
                      aria-label={"File for " + o.name}
                      name="pdf"
                      accept="application/pdf"
                    />
                    <button>{product ? "Replace PDF" : "List PDF"}</button>
                  </>
                )}
              </form>
            );
          })}
        <h2>Recent purchases</h2>
        {!orders.length && <p>Paid orders will appear here.</p>}
        {orders.map((o) => (
          <form action={change} className="row" key={o.id}>
            <strong>
              {o.label} · {money(o.amount, o.currency)}
            </strong>
            {o.origin_title && <span>From post · {o.origin_title}</span>}
            {o.paid_at.toISOString().slice(0, 10)}
            {o.revoked_at ? (
              "Revoked"
            ) : o.downloaded_at ? (
              "Downloaded"
            ) : (
              <button name="revoke" value={o.id} className="secondary">
                Revoke access
              </button>
            )}
          </form>
        ))}
      </section>
      {page && s.role === "owner" && (
        <section className="panel fields my-6" id="domain">
          <h2>Custom domain</h2>
          {result === "dns" && (
            <p role="alert">
              Check the subdomain and DNS records. Allow five minutes between
              checks.
            </p>
          )}
          {domain ? (
            <form className="fields" action={manage}>
              <strong>
                {domain.hostname} ·{" "}
                {target &&
                domain.target === target &&
                domain.verified_until &&
                domain.verified_until > new Date()
                  ? "Connected"
                  : "Pending"}
              </strong>
              {target && (
                <>
                  <p>
                    Add both records with your DNS provider and keep them in
                    place. DNS changes can take time. Publish the store to make
                    it visible.
                  </p>
                  <code className="break-all">
                    CNAME {domain.hostname} → {target}
                  </code>
                  <code className="break-all">
                    TXT _ics.{domain.hostname} → ics={domain.challenge}
                  </code>
                  <button name="verify">Check DNS</button>
                </>
              )}
              <button
                className="secondary"
                name="remove"
                value={domain.challenge}
              >
                Disconnect domain
              </button>
            </form>
          ) : target ? (
            <form action={manage} className="fields">
              <label>
                Store subdomain
                <input
                  name="hostname"
                  placeholder="shop.yourbrand.com"
                  required
                  maxLength={245}
                />
              </label>
              <button>Get DNS records</button>
            </form>
          ) : (
            <p>
              Custom domains will be available once the platform DNS target is
              configured.
            </p>
          )}
        </section>
      )}
    </Shell>
  );
}
