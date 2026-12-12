import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { domainStore } from "@/lib/commerce/domains";
import { store } from "@/lib/commerce/store";
import { ShopView } from "@/app/shop-view";
import { themes } from "@/lib/themes";
export const dynamic = "force-dynamic";
export default async function Domain() {
  const host = (await headers()).get("host") || "";
  const binding = await domainStore(host);
  if (!binding) notFound();
  const { page, products } = await store(
    binding.actor,
    binding.workspace,
  ).read();
  if (!page?.published || page.handle !== binding.handle) notFound();
  const url = process.env.APP_URL + "/s/" + page.handle;
  return (
    <main
      className="shop-public"
      style={{
        background: themes.find((t) => t.name === page.theme)?.palette[0],
      }}
    >
      <h1 className="sr-only">{page.name}</h1>
      <ShopView page={page} products={products} canonical={url} />
      {page.optin && (
        <section className="panel">
          <a className="blue" href={url + "#join"}>
            Join the mailing list →
          </a>
        </section>
      )}
    </main>
  );
}
