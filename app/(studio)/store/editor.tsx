"use client";
import { useState } from "react";
import { themes } from "@/lib/themes";
import { ShopView } from "@/app/shop-view";
import type { Shop, Product } from "@/lib/commerce/store";
export default function Editor({
  initial,
  products,
  save,
}: {
  initial: Omit<Shop, "ready" | "account" | "revision">;
  products: Product[];
  save: (form: FormData) => Promise<void>;
}) {
  const [p, set] = useState(initial);
  return (
    <div className="columns">
      <form action={save} className="panel fields">
        <h2>Storefront</h2>
        <div className="pair">
          {(["handle", "name"] as const).map((k) => (
            <label key={k}>
              {k === "handle" ? "Your link · /s/" : "Name on the page"}
              <input
                required
                maxLength={k === "handle" ? 40 : 80}
                pattern={
                  k === "handle" ? "[a-z0-9][a-z0-9\\-]{2,39}" : undefined
                }
                name={k}
                value={p[k]}
                placeholder={
                  k === "handle" ? "your-name" : "Your name or brand"
                }
                onChange={(e) => set({ ...p, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <label>
          Headline
          <input
            name="headline"
            required
            maxLength={150}
            value={p.headline}
            onChange={(e) => set({ ...p, headline: e.target.value })}
          />
        </label>
        <label>
          Bio
          <textarea
            name="bio"
            rows={3}
            maxLength={600}
            value={p.bio}
            onChange={(e) => set({ ...p, bio: e.target.value })}
          />
        </label>
        <fieldset>
          <legend className="eyebrow mb-3">Theme</legend>
          <div className="theme-choice">
            {themes.map((t) => (
              <label
                key={t.name}
                style={{
                  background: t.palette[0],
                  color: t.palette[1],
                  borderColor: p.theme === t.name ? t.palette[2] : undefined,
                }}
              >
                <input
                  type="radio"
                  name="theme"
                  value={t.name}
                  checked={p.theme === t.name}
                  onChange={() => set({ ...p, theme: t.name })}
                />
                <span style={{ background: t.palette[2] }} />
                {t.name}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="check consent-label">
          <input
            type="checkbox"
            name="published"
            defaultChecked={p.published}
          />{" "}
          Publish this page and listed products
        </label>
        <label className="check consent-label">
          <input type="checkbox" name="optin" defaultChecked={p.optin} />{" "}
          Collect confirmed email signups
        </label>
        <details>
          <summary>Welcome emails · days 0, 2 and 5</summary>
          <p className="hint">
            Leave a message blank to skip it. Emails stop after a purchase or
            unsubscribe.
          </p>
          {[0, 2, 5].map((d, i) => (
            <label key={d}>
              Day {d}
              <textarea
                name="welcome"
                rows={3}
                maxLength={1200}
                defaultValue={p.welcome[i]}
              />
            </label>
          ))}
        </details>
        <button>Save storefront</button>
      </form>
      <section className="panel fields self-start">
        <h2>Preview</h2>
        <div className="inset">/s/{p.handle || "your-name"}</div>
        <ShopView
          preview
          page={p}
          products={
            products.length
              ? products
              : [
                  {
                    name: "Your first product",
                    details: "Add a PDF below to list an offer.",
                    file: "sample",
                    price: 2900,
                    currency: "USD",
                  },
                ]
          }
        />
      </section>
    </div>
  );
}
