"use client";
import { reportFailure } from "@/lib/failures";
import { useState, useRef } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Plus,
  MessageSquareQuote,
  UsersRound,
  ArrowLeft,
} from "lucide-react";
import {
  customerInput,
  fromBrand,
  stages,
  type Customer,
  type CustomerAnswers,
} from "@/lib/customers";
import { CreateButton } from "@/app/launch";
import { changeProfile } from "./actions";
import css from "./profiles.module.css";
const steps = ["The person", "Their words", "Objections"];
type Props = {
  workspace: string;
  initial: CustomerAnswers;
  manage: boolean;
  rows: (Customer & { mix: Record<string, number> })[];
  products: { id: string; name: string; avatarId: string | null }[];
};
type Form = {
  id?: string;
  name: string;
  answers: CustomerAnswers;
  revision: number;
};
function PostStarters({
  profile,
  linked,
}: {
  profile: Customer;
  linked: Props["products"];
}) {
  const a = profile.answers;
  const choices = [
    {
      label: "Name the problem",
      intent: "Grow",
      format: "Reel",
      title: a.problem,
    },
    {
      label: "Show the outcome",
      intent: "Brand",
      format: "Carousel",
      title: a.desire,
    },
    ...a.objections.map((o, i) => ({
      label: "Answer objection " + (i + 1),
      intent: linked.length ? "Sell" : "Brand",
      format: "Carousel",
      title: o.concern + " " + o.answer,
    })),
  ] as const;
  const [index, pick] = useState(0);
  const choice = choices[index] ?? choices[0];
  return (
    <div className={css.starters}>
      <div className="row">
        <span className="eyebrow blue">Post starters</span>
        <Link href={"/content?reader=" + profile.id}>View content →</Link>
      </div>
      <div className={css.options}>
        {choices.map((item, i) => (
          <button
            key={item.label}
            type="button"
            aria-pressed={i === index}
            onClick={() => pick(i)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        <p>{choice.title}</p>
        <div className="row">
          <span className="hint">
            {choice.intent} ·{" "}
            {choice.format === "Reel" ? "Reel script" : choice.format}
          </span>
          <CreateButton
            className="secondary small"
            seed={{
              title: choice.title,
              avatarId: profile.id,
              intent: choice.intent,
              offerId:
                choice.intent === "Sell" && linked.length === 1
                  ? linked[0].id
                  : undefined,
              format: choice.intent === "Grow" ? "Reel" : "Carousel",
            }}
          >
            Use this idea <ArrowRight size={15} />
          </CreateButton>
        </div>
      </div>
    </div>
  );
}
export default function Profiles({
  workspace,
  initial,
  manage,
  rows,
  products,
}: Props) {
  const active = rows.filter((p) => !p.archived),
    archived = rows.filter((p) => p.archived);
  const [form, edit] = useState<Form>(),
    [step, at] = useState(0),
    [error, fail] = useState(""),
    [status, say] = useState(""),
    [busy, wait] = useState(false);
  const top = useRef<HTMLHeadingElement>(null);
  const focus = () => requestAnimationFrame(() => top.current?.focus());
  function open(value?: Form) {
    edit(value);
    at(0);
    fail("");
    say("");
    focus();
  }
  async function save(data: Form, archive?: boolean) {
    if (busy) return;
    wait(true);
    fail("");
    say("");
    try {
      const issue = await changeProfile(workspace, data, archive);
      if (issue) {
        fail(issue);
        return;
      }
      open();
      say(
        archive
          ? "Profile archived. Existing drafts are unchanged."
          : archive === false
            ? "Profile restored."
            : "Profile saved. Choose it in Create or set it on an offer.",
      );
    } catch (failure) {
      reportFailure("profile.save", failure);
      fail("Couldn’t save. Your answers are still here. Try again.");
    } finally {
      wait(false);
    }
  }
  const heading = (
    <>
      <div className="eyebrow blue">Brand kit · Ideal customers</div>
      <h1 ref={top} tabIndex={-1} className={css.title}>
        {form
          ? form.id
            ? "Edit customer profile"
            : "New customer profile"
          : "Customer profiles"}
      </h1>
    </>
  );
  if (!form)
    return (
      <>
        <div className="row">
          <div>
            {heading}
            <p>Choose who you’re speaking to for each product or post.</p>
          </div>
          {manage && (
            <button
              onClick={() =>
                open({ name: "", revision: 0, answers: fromBrand() })
              }
            >
              <Plus size={18} />
              New profile
            </button>
          )}
        </div>
        {status && (
          <p role="status" className="inset">
            {status}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {!active.length && (
          <section className={css.empty}>
            <div className={css.symbol}>
              <UsersRound size={34} />
            </div>
            <h2>Start with one real conversation.</h2>
            <p>
              Capture the problem in your customer’s words, what they want
              instead and the questions they ask before buying.
            </p>
            {manage ? (
              <div className="actions-inline">
                <button
                  onClick={() =>
                    open({ name: "", revision: 0, answers: fromBrand() })
                  }
                >
                  Start the interview <ArrowRight size={16} />
                </button>
                {(initial.who || initial.problem) && (
                  <button
                    className="secondary"
                    onClick={() =>
                      open({ name: "", revision: 0, answers: initial })
                    }
                  >
                    Start from brand answers
                  </button>
                )}
              </div>
            ) : (
              <p>Ask a workspace manager to add the first profile.</p>
            )}
          </section>
        )}
        <div className={css.grid}>
          {active.map((p) => {
            const a = p.answers,
              linked = products.filter((o) => o.avatarId === p.id);
            return (
              <article key={p.id} className={"panel " + css.card}>
                <div className={css.identity}>
                  <div className="row">
                    <div className="eyebrow blue">{stages[a.stage]}</div>
                    <MessageSquareQuote className="blue" size={22} />
                  </div>
                  <h2>{p.name}</h2>
                  <span>{a.who}</span>
                  <blockquote>“{a.problem}”</blockquote>
                  <div>
                    <div className="eyebrow">Wants</div>
                    {a.desire}
                  </div>
                  <div className={css.chips}>
                    {a.language
                      .split("\n")
                      .filter(Boolean)
                      .slice(0, 4)
                      .map((phrase, i) => (
                        <span key={i}>{phrase}</span>
                      ))}
                  </div>
                  <details>
                    <summary>
                      View profile · {a.objections.length}{" "}
                      {a.objections.length === 1 ? "objection" : "objections"}
                    </summary>
                    {[
                      ["Their day", a.day],
                      ["Already tried", a.tried],
                      ["Language", a.language],
                      ["Avoid", a.avoid],
                      ["Poor fit", a.unsuitable],
                    ].map(
                      ([k, v]) =>
                        v && (
                          <p key={k}>
                            <strong>{k}</strong>
                            <br />
                            {v}
                          </p>
                        ),
                    )}
                    {a.objections.map((o, i) => (
                      <p key={i}>
                        <strong>“{o.concern}”</strong>
                        <br />
                        {o.answer}
                      </p>
                    ))}
                    {manage && (
                      <button
                        className="secondary small"
                        disabled={busy}
                        onClick={() => {
                          if (
                            confirm(
                              "Archive this profile? It will remain available to restore.",
                            )
                          )
                            void save(p, true);
                        }}
                      >
                        Archive profile
                      </button>
                    )}
                  </details>
                </div>
                <div className={css.ideas}>
                  <PostStarters key={p.revision} profile={p} linked={linked} />
                  {Object.keys(p.mix).length > 0 && (
                    <div>
                      <p className="eyebrow">Saved content by goal</p>
                      <div className={css.mix}>
                        {["Grow", "Brand", "Sell"].map((goal) => (
                          <Link
                            key={goal}
                            href={"/content?reader=" + p.id + "&goal=" + goal}
                          >
                            <span>{goal}</span>
                            <strong>{p.mix[goal] ?? 0}</strong>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <div className={css.bottom}>
                  <Link className="blue" href="/offers">
                    {linked.length
                      ? linked.map((o) => o.name).join(" · ")
                      : "Assign to an offer →"}
                  </Link>
                  <div className="actions-inline">
                    <CreateButton seed={{ title: "", avatarId: p.id }}>
                      Create a post
                    </CreateButton>
                    {manage && (
                      <button
                        disabled={busy}
                        className="secondary"
                        onClick={() => open(p)}
                      >
                        Edit profile
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        {!!archived.length && (
          <details className="panel">
            <summary>Archived profiles · {archived.length}</summary>
            {archived.map((p) => (
              <div className="row mt-4" key={p.id}>
                {p.name}
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => save(p, false)}
                >
                  Restore
                </button>
              </div>
            ))}
          </details>
        )}
        <p className="hint">
          Profiles are shared inside this workspace. Owners and admins can
          manage them. Everyone here can choose one when writing.
        </p>
      </>
    );
  const a = form.answers;
  function set(patch: Partial<CustomerAnswers>) {
    edit({ ...form!, answers: { ...a, ...patch } });
    fail("");
  }
  function area(
    key: Exclude<keyof CustomerAnswers, "stage" | "objections">,
    label: string,
    hint: string,
    max = 600,
    required = false,
  ) {
    return (
      <label>
        {label}
        {!required && <small>Optional</small>}
        <textarea
          value={a[key]}
          required={required}
          placeholder={hint}
          rows={key === "language" ? 4 : 2}
          maxLength={max}
          onChange={(e) => set({ [key]: e.target.value })}
        />
      </label>
    );
  }
  function move(next: number) {
    at(next);
    fail("");
    focus();
  }
  return (
    <>
      {heading}
      <div className={css.steps}>
        {steps.map((s, i) => (
          <span key={s} aria-current={i === step ? "step" : undefined}>
            <b>{i < step ? <Check size={15} /> : i + 1}</b>
            {s}
          </span>
        ))}
      </div>
      <div className={css.layout}>
        <form
          className={"panel " + css.questions}
          onSubmit={(e) => {
            e.preventDefault();
            if (
              (step === 0 && (!form.name.trim() || !a.who.trim())) ||
              (step === 1 &&
                (!a.problem.trim() || !a.desire.trim() || !a.language.trim()))
            )
              return fail("Fill in the required answers before continuing.");
            if (
              step === 1 &&
              a.language.split("\n").some((l) => l.length > 160)
            )
              return fail(
                "Keep each phrase under 161 characters. Use one line per phrase.",
              );
            if (step < 2) return move(step + 1);
            if (!customerInput.safeParse(form).success)
              return fail(
                "Complete each objection and its answer, or remove the pair.",
              );
            void save(form);
          }}
        >
          <fieldset className="fields" disabled={busy}>
            {step === 0 ? (
              <>
                <h2>Picture one customer</h2>
                <p className="hint">
                  Use a descriptive label. Leave out real names, contact details
                  and private messages.
                </p>
                <label>
                  Profile name
                  <input
                    required
                    value={form.name}
                    maxLength={80}
                    onChange={(e) => edit({ ...form, name: e.target.value })}
                    placeholder="First-time workshop hosts"
                  />
                </label>
                {area(
                  "who",
                  "Who are they and what are they trying to do?",
                  "A solo consultant preparing to run their first paid workshop.",
                  600,
                  true,
                )}
                {area(
                  "day",
                  "When do they notice the problem?",
                  "On Friday, looking at an empty registration list.",
                )}
                <label>
                  How close are they to buying?
                  <select
                    value={a.stage}
                    onChange={(e) =>
                      set({ stage: e.target.value as CustomerAnswers["stage"] })
                    }
                  >
                    {Object.entries(stages).map(([id, title]) => (
                      <option key={id} value={id}>
                        {title}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : step === 1 ? (
              <>
                <h2>Use their exact words</h2>
                <p className="hint">
                  Use phrases you have permission to share. These words can
                  appear in a draft.
                </p>
                {area(
                  "problem",
                  "How do they describe the problem?",
                  "I keep posting about it and nobody signs up.",
                  220,
                  true,
                )}
                {area(
                  "desire",
                  "What would a good outcome look like?",
                  "Fill the first ten seats without spending all day online.",
                  200,
                  true,
                )}
                {area(
                  "language",
                  "Which phrases do they use?",
                  "an empty room\nmy first ten seats\nwhere to start",
                  600,
                  true,
                )}
                <div className="hint">
                  One phrase per line, up to 160 characters each. Put the most
                  useful one first.
                </div>
                {area(
                  "tried",
                  "What have they tried already?",
                  "More posts and early discounts.",
                )}
                {area(
                  "avoid",
                  "Which words turn them away?",
                  "Hustle, overnight success, guaranteed.",
                )}
              </>
            ) : (
              <>
                <h2>Answer their hesitation</h2>
                <p className="hint">
                  Pair each objection with a response you can stand behind.
                  Include evidence or limits where relevant. Put the most common
                  concern first.
                </p>
                {a.objections.map((o, i) => (
                  <div className={css.objection} key={i}>
                    <div className="row">
                      <strong>Objection {i + 1}</strong>
                      <button
                        type="button"
                        className="secondary small"
                        onClick={() =>
                          set({
                            objections: a.objections.filter((_, j) => i !== j),
                          })
                        }
                      >
                        Remove
                      </button>
                    </div>
                    {(["concern", "answer"] as const).map((k) => (
                      <label key={k}>
                        {k === "concern"
                          ? "What do they say?"
                          : "How would you answer?"}
                        <textarea
                          rows={2}
                          placeholder={
                            k === "concern"
                              ? "What if I can’t attend live?"
                              : "We share a recording the next day."
                          }
                          required
                          maxLength={k === "concern" ? 200 : 220}
                          value={o[k]}
                          onChange={(e) =>
                            set({
                              objections: a.objections.map((v, j) =>
                                j === i ? { ...v, [k]: e.target.value } : v,
                              ),
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                ))}
                {a.objections.length < 5 && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      set({
                        objections: [
                          ...a.objections,
                          { concern: "", answer: "" },
                        ],
                      })
                    }
                  >
                    <Plus size={16} />
                    Add objection
                  </button>
                )}
                {area(
                  "unsuitable",
                  "Who would be a poor fit?",
                  "Someone looking for a fully managed service.",
                )}
              </>
            )}
            {error && <div role="alert">{error}</div>}
            <div className="row">
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  if (step) move(step - 1);
                  else if (confirm("Discard this interview?")) open();
                }}
              >
                <ArrowLeft size={15} />
                {step ? "Back" : "Cancel"}
              </button>
              <button type="submit" key={step}>
                {busy ? "Saving…" : step === 2 ? "Save profile" : "Continue"}
                <ArrowRight size={16} />
              </button>
            </div>
          </fieldset>
        </form>
        <aside className={"panel " + css.preview}>
          <div className="eyebrow blue">Writing brief · Live preview</div>
          <h2>{form.name || "Your customer"}</h2>
          <p>{a.who || "Describe the person who will read your post."}</p>
          <div className="eyebrow">Opening</div>
          <blockquote>
            {a.problem
              ? "“" + a.problem + "”"
              : "Their own description of the problem will appear here."}
          </blockquote>
          {a.desire && <p>{a.desire}</p>}
          <div className={css.chips}>
            {a.language
              .split("\n")
              .filter(Boolean)
              .slice(0, 5)
              .map((v, i) => (
                <span key={i}>{v}</span>
              ))}
          </div>
          {a.objections[0] && (
            <p>
              <strong>{a.objections[0].concern}</strong>
              <br />
              {a.objections[0].answer}
            </p>
          )}
          <p className="hint">
            Select this profile in Create, or assign it to an offer. Existing
            posts keep their wording until you edit them.
          </p>
        </aside>
      </div>
    </>
  );
}
