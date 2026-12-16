import { track } from "@/lib/trace";
import { resolve, store } from "@/lib/commerce/store";
import { canSell } from "@/lib/commerce/payments";
import { signupReady, signup } from "@/lib/commerce/mail";
import { ShopView } from "@/app/shop-view";
import { notFound, redirect } from "next/navigation";
import { themes } from "@/lib/themes";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ ref?: string; check?: string; newsletter?: string }>;
}) {
  const { handle } = await params,
    s = await resolve("public", handle);
  if (!s) notFound();
  const { page, products } = await store(s.user, s.id).read();
  if (!page?.published || page.handle !== handle) notFound();
  const { ref, newsletter } = await searchParams;
  const focused = page.optin && newsletter === "1";
  async function join(f: FormData) {
    "use server";
    return track("action.s.handle.join", async () => {
      if (f.has("permission") && !f.get("website"))
        await signup(handle, f.get("email"));
      redirect(
        "/s/" +
          handle +
          (focused ? "?newsletter=1&check=1#join" : "?check=1#join"),
      );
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
      {!focused && (
        <ShopView
          origin={
            typeof ref === "string" && ref.length === 80 ? ref : undefined
          }
          page={page}
          products={products}
          checkout={page.ready && canSell()}
        />
      )}
      {page.optin && (
        <section className="panel fields" id="join">
          {focused && <div className="eyebrow">{page.name}</div>}
          <h2>{page.journey?.headline || "Stay in touch"}</h2>
          {page.journey?.intro && <p>{page.journey.intro}</p>}
          {(await searchParams).check ? (
            <p role="status">
              If eligible, check your email for a confirmation link.
            </p>
          ) : signupReady(s.id, page.welcome, page.journey) ? (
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
