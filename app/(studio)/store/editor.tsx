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
        <details id="sequence" open={true}>
          <summary>Signup page &amp; welcome sequence</summary>
          <label>
            Signup heading
            <input
              name="joinTitle"
              maxLength={140}
              defaultValue={p.journey.headline}
            />
          </label>
          <label>
            What will readers receive?
            <textarea
              name="intro"
              rows={3}
              maxLength={450}
              defaultValue={p.journey.intro}
            />
          </label>
          <label>
            Tag confirmed signups
            <input
              name="signupTag"
              defaultValue={p.journey.signupTag}
              maxLength={40}
            />
          </label>
          <label>
            Resource link for the first email
            <input
              name="gift"
              type="url"
              pattern="https://.+"
              placeholder="https://…"
              defaultValue={p.journey.gift}
            />
          </label>
          <p className="hint">
            Share /s/{p.handle}?newsletter=1. Confirmation starts this sequence.
            Add a first message to deliver your resource. Set increasing days up
            to 30. New timing applies to future signups.
          </p>
          <p className="hint">
            Leave a message blank to skip it. Emails stop after a purchase or
            unsubscribe.
          </p>
          {p.journey.days.map((d, i) => (
            <div key={i} className="inset fields">
              {i === 0 ? (
                <strong>On confirmation</strong>
              ) : (
                <label>
                  Send on day
                  <input
                    type="number"
                    required
                    name="stepDay"
                    min={i}
                    max={29 + i - 1}
                    defaultValue={d}
                  />
                </label>
              )}
              {i > 0 && <strong>Default follow-up</strong>}
              <label>
                Subject
                <input
                  name="stepSubject"
                  defaultValue={p.journey.subjects[i]}
                  maxLength={140}
                />
              </label>
              <label>
                Message {i + 1}
                <textarea
                  name="welcome"
                  rows={3}
                  maxLength={1200}
                  defaultValue={p.welcome[i]}
                />
              </label>
              {i > 0 && (
                <details open={!!p.journey.branches[i - 1].tag}>
                  <summary>Customize this follow-up by tag</summary>
                  <div className="fields">
                    <p className="hint">
                      People with this tag at send time get the alternate
                      message instead. Leave its message blank to skip them.
                      Everyone else gets the default above.
                    </p>
                    <label>
                      If the subscriber has this tag
                      <input
                        maxLength={40}
                        name={"tag" + i}
                        defaultValue={p.journey.branches[i - 1].tag}
                        placeholder="e.g. workshop"
                      />
                    </label>
                    <label>
                      Alternate subject
                      <input
                        name={"subject" + i}
                        maxLength={140}
                        defaultValue={p.journey.branches[i - 1].subject}
                        placeholder="Use the default subject"
                      />
                    </label>
                    <label>
                      Alternate message
                      <textarea
                        name={"body" + i}
                        rows={3}
                        maxLength={1200}
                        defaultValue={p.journey.branches[i - 1].message}
                      />
                    </label>
                  </div>
                </details>
              )}
            </div>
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
