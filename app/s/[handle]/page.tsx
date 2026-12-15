import { track } from "@/lib/trace";
import { resolve, store } from "@/lib/commerce/store";
import { canSell } from "@/lib/commerce/payments";
import { deliveryReady, signup } from "@/lib/commerce/mail";
import { ShopView } from "@/app/shop-view";
import { notFound, redirect } from "next/navigation";
import { themes } from "@/lib/themes";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ ref?: string; check?: string }>;
}) {
  const { handle } = await params,
    s = await resolve("public", handle);
  if (!s) notFound();
  const { page, products } = await store(s.user, s.id).read();
  if (!page?.published || page.handle !== handle) notFound();
  const ref = (await searchParams).ref;
  async function join(f: FormData) {
    "use server";
    return track("action.s.handle.join", async () => {
      if (deliveryReady() && f.has("permission") && !f.get("website"))
        await signup(handle, f.get("email"));
      redirect("/s/" + handle + "?check=1#join");
    });
  }
  return (
    <main
      className="shop-public"
      style={{
        background: themes.find((t) => t.name === page.theme)?.palette[0],
      }}
    >
      <h1 className="sr-only">{page.name}</h1>
      <ShopView
        origin={typeof ref === "string" && ref.length === 80 ? ref : undefined}
        page={page}
        products={products}
        checkout={page.ready && canSell()}
      />
      {page.optin && (
        <section className="panel fields" id="join">
          <h2>Stay in touch</h2>
          {(await searchParams).check ? (
            <p role="status">
              If eligible, check your email for a confirmation link.
            </p>
          ) : deliveryReady() ? (
            <form className="fields" action={join}>
              <label>
                Email address
                <input type="email" maxLength={254} name="email" required />
              </label>
              <input type="hidden" name="website" />
              <label className="check consent-label">
                <input type="checkbox" name="permission" required /> Send me
                emails from {page.name}. I can unsubscribe anytime.
              </label>
              <button>Join the list</button>
            </form>
          ) : (
            <p>Signups are currently closed.</p>
          )}
        </section>
      )}
    </main>
  );
}
