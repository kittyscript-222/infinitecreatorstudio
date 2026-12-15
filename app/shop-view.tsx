import { themes } from "@/lib/themes";
type Item = {
  file: string;
  name: string;
  details: string;
  price: number;
  currency: string;
};
export function ShopView({
  page,
  products,
  origin,
  checkout = false,
  preview = false,
  canonical,
}: {
  page: {
    theme: string;
    name: string;
    headline: string;
    bio: string;
    handle: string;
  };
  products: Item[];
  origin?: string;
  checkout?: boolean;
  preview?: boolean;
  canonical?: string;
}) {
  const t = themes.find((x) => x.name === page.theme) || themes[0],
    [paper, ink, accent] = t.palette;
  return (
    <div className="shop" style={{ background: paper, color: ink }}>
      <div className="shop-icon" style={{ background: accent }}>
        {(page.name || "Your name")
          .split(/\s+/)
          .map((s) => s[0])
          .slice(0, 2)
          .join("")
          .toUpperCase()}
      </div>
      <div className="eyebrow">@{page.handle || "your-name"}</div>
      <h2
        style={{
          fontFamily:
            t.fonts === "Serif"
              ? "Georgia,serif"
              : t.fonts === "Mono"
                ? "monospace"
                : "inherit",
        }}
      >
        {page.name || "Your name"}
      </h2>
      <strong>{page.headline || "One line about your work"}</strong>
      <p>{page.bio}</p>
      {products.map((p) => (
        <article
          id={"product-" + p.file}
          key={p.file}
          style={{ borderColor: accent + "33" }}
        >
          <div className="row">
            <h3>{p.name}</h3>
            <strong style={{ color: accent }}>
              {new Intl.NumberFormat("en-US", {
                style: "currency",
                currency: p.currency,
              }).format(p.price / 100)}
            </strong>
          </div>
          <p>{p.details}</p>
          {canonical ? (
            <a
              className="button"
              style={{ background: accent, color: "white" }}
              href={canonical + "#product-" + p.file}
            >
              View purchase options →
            </a>
          ) : (
            <form method="post" action="/api/store/checkout" target="_top">
              <input type="hidden" name="handle" value={page.handle} />
              {origin && <input type="hidden" name="origin" value={origin} />}
              <input type="hidden" name="file" value={p.file} />
              <button
                style={{ background: accent }}
                disabled={preview || !checkout}
              >
                {preview
                  ? "Purchase PDF"
                  : checkout
                    ? "Buy PDF"
                    : "Checkout unavailable"}
              </button>
            </form>
          )}
        </article>
      ))}
    </div>
  );
}
