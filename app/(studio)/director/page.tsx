import PostingProgress from "./posting-progress";
import { postingProgress } from "@/lib/posting-goals";
import { CreateButton } from "@/app/launch";
import { editSignature } from "@/lib/creative-brief";
import { choices as ratingOptions } from "@/lib/creator-taste";
import DNAStudio from "./dna";
import { performanceEvidence } from "@/lib/dna-evidence";
import { formats } from "@/lib/creative-dna";
import { storyIdeas, explainIdea } from "@/lib/story-vault";
import { tasteGuidance } from "@/lib/creator-taste";
import Quality from "./quality";
import { quality } from "@/lib/db/quality";
import { cuts } from "@/lib/writing-rules";
import { reportFailure } from "@/lib/failures";
import { inbox } from "@/lib/db/inbox";
import FreshFeed from "../fresh-feed";
import { directorPlan } from "@/lib/director-plan";

import PostIdeas from "./post-ideas";
import { shortlist } from "@/lib/editorial-lab";
import {
  audienceIdeas,
  pillarIdeas,
  starterIdeas,
  type PostIdea,
} from "@/lib/post-ideas";
import { configured } from "@/lib/ai/provider";
import { Tools, Pane } from "./tools";
import { CalendarDays, ArrowRight } from "lucide-react";
import { postCohort } from "@/lib/operations-review";
import { comparisons } from "@/lib/creative-review";
import Sources from "./sources";
import {
  copyPatterns,
  copyMutes,
  traits,
  rhythmTraits,
} from "@/lib/creative-memory";
import Memory from "./memory";
import { formatPatterns } from "@/lib/voice-patterns";
import { digest } from "@/lib/db/scoped";
import { formatSignals, commercialRows } from "@/lib/growth-plan";
import Link from "next/link";
import { redirect } from "next/navigation";
import Shell from "@/app/shell";
import { workspacePage } from "@/lib/site-metadata";
import { currentAccount } from "@/lib/account";
import { context } from "@/lib/context";
import { intelligence } from "@/lib/db/intelligence";
import { evidence, margin } from "@/lib/intelligence";
import { planning } from "@/lib/db/planning";
import { workspaceLimits } from "@/lib/db/tier";
import { linkedSales } from "@/lib/db/commercial";
import { platform } from "@/lib/ai/model";
import { content } from "@/lib/db/content";
import { Edit } from "./form";
import css from "./director.module.css";
export const metadata = workspacePage("Content Director");
const prompts = [
  [
    "audience",
    "Who should recognize themselves in this post?",
    "Freelancers sending their first project quote.",
  ],
  [
    "language",
    "Which phrases do they use?",
    "“What if they say it costs too much?”",
  ],
  [
    "stories",
    "What stories can we tell firsthand?",
    "I sent my first quote with three prices and no recommendation.",
  ],
  [
    "beliefs",
    "What do you believe about your work?",
    "A clear scope makes it easier to say yes.",
  ],
  [
    "avoid",
    "What should your copy leave out?",
    "Guaranteed results, jargon, artificial urgency",
  ],
  [
    "objections",
    "What objections come up? How do you answer them?",
    "“I can’t afford it.” Offer a smaller first project.",
  ],
] as const;
const money = (amount: number, currency = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
    amount / 100,
  );
import { readGuideBrain } from "@/lib/db/guide-profile";
import { guideFields, guideFormats } from "@/lib/guide-fields";
import type { GuideProfile } from "@/lib/guide-profile";
function GuideAnswers({
  profile,
  previous = false,
}: {
  profile: GuideProfile;
  previous?: boolean;
}) {
  return (
    <details className="inset" style={{ overflowWrap: "anywhere" }}>
      <summary>
        {previous ? "Previous Guide import" : "Your Guide answers"} ·{" "}
        {Object.keys(profile.fields).length} answers
      </summary>
      <p>
        These are the answers you approved in the Guide. You can edit the
        shorter writing notes below without changing your original answers.
      </p>
      {profile.avatar && (
        <p>
          {profile.avatar.name} · {profile.avatar.stage.replaceAll("_", " ")}
        </p>
      )}
      {profile.product && (
        <p>
          {guideFormats[profile.product.format]} ·{" "}
          <strong>{profile.product.title}</strong>
          <br />
          {profile.product.outcome}
        </p>
      )}
      {Object.entries(profile.fields).map(([k, v]) => (
        <details key={k}>
          <summary>
            {guideFields[+k]}
            {v.kind === "observed"
              ? " · Firsthand evidence"
              : +k < 28
                ? " · Working idea"
                : ""}
          </summary>
          <p style={{ whiteSpace: "pre-wrap" }}>{v.text}</p>
        </details>
      ))}
      <Link href="/guide#brain" className="blue">
        Review in the Guide →
      </Link>
    </details>
  );
}
export default async function Director({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; post?: string }>;
}) {
  const s = await context();
  if (s.role === "member") redirect("/overview");
  const { active } = await currentAccount(),
    account = active?.id;
  const now = new Date(),
    params = await searchParams;
  const month =
    params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month)
      ? params.month
      : now.toISOString().slice(0, 7);
  const db = intelligence(s.userId, s.id, account);
  const access = await workspaceLimits(s.userId, s.id);
  const collection = content(s.userId, s.id);
  const [
    policy,
    training,
    brain,
    files,
    posts,
    watch,
    ledger,
    profile,
    savedIdeas,
    offers,
    balance,
    trends,
    activity,
    feedback,
    frequency,
    counts,
  ] = await Promise.all([
    quality(s.userId, s.id, account).read(),
    db.dna.read(),
    readGuideBrain(s.userId, s.id, account),
    db.files.read(),
    planning(s.userId, s.id).stats(account),
    access.automatic ? db.watch.read() : null,

    access.portal && account ? db.costs.read() : null,
    s.profile(),
    collection.list("idea", 24, account),
    s.offers(),
    collection.balance(),
    collection.list("trend", 24, account),
    db.activity(),
    db.decisions.read(),
    db.postingGoals.read(),
    active && !active.manual && !active.expired
      ? inbox(s.userId, s.id, active.id)
          .questionCounts(true)
          .catch((error) => {
            reportFailure("director.questions", error);
            return undefined;
          })
      : undefined,
  ]);
  const [goalActivity, results, sales] = await Promise.all([
    frequency.value?.daily || frequency.value?.weekly
      ? planning(s.userId, s.id).postingActivity(now, account)
      : null,
    access.automatic ? db.outcomesFor(posts.map((p) => p.id)) : null,
    access.automatic ? linkedSales(s.userId, s.id, posts) : [],
  ]);
  const examples = profile.learnEdits
    ? await content(s.userId, s.id).examples(
        account,
        undefined,
        brain.value?.since,
      )
    : [];
  const edits = profile.learnEdits
    ? await db.openings(brain.value?.since, true)
    : [];
  const ratingStore = await db.taste.read();
  const ratings = ratingStore.value ?? [];
  const patterns = formatPatterns(edits, brain.value?.ignoredOpenings);
  const muted = copyMutes(brain.value?.muted);
  const habits = ["reel", "carousel"].flatMap((kind) =>
    copyPatterns(edits.filter((e) => e.kind === kind)).map((t) => ({
      ...t,
      kind,
    })),
  );
  const scope = { workspace: s.id, account: account ?? "" };
  const goal = brain.value?.goal ?? "Engagement";
  const tests = comparisons(posts, goal, now);
  const wins = evidence(posts, goal, now);
  const refs = watch?.value ?? [];
  const report = ledger?.value?.find((c) => c.month === month);
  const profit = report && margin(report);
  const scopedPosts = posts.filter(
    (p) =>
      account ||
      (!p.sourceConnection &&
        (!p.external || p.external.startsWith("recorded:workspace:"))),
  );
  const signals = results
    ? formatSignals(scopedPosts, results.value ?? {}, now)
    : [];
  const leaders = results
    ? commercialRows(scopedPosts, results.value ?? {}, sales)
        .filter(
          ({ metrics: m }) => m.leads || m.bookings || m.orders || m.external,
        )
        .sort(
          ({ metrics: a }, { metrics: b }) =>
            b.orders - a.orders ||
            b.bookings - a.bookings ||
            b.external - a.external ||
            b.leads - a.leads,
        )
        .slice(0, 5)
    : [];
  const followUps = shortlist(
    scopedPosts,
    goal,
    now,
    results?.value ?? null,
    refs,
    sales.map((g) => ({
      id: g.post!.id,
      amount: g.amount,
      currency: g.currency,
      count: g.count,
    })),
  )
    .filter((p) => !p.repeated && platform.some((x) => x === p.network))
    .slice(0, 6)
    .map((p): PostIdea => ({
      title: p.title,
      origin: "Follow-up",
      topic: p.title,
      detail:
        "Turn this topic into a practical checklist. " +
        (p.orders.length
          ? "This post led to a tracked order. "
          : p.outcome?.bookings
            ? "You recorded bookings for this post. "
            : p.outcome?.leads
              ? "You recorded leads for this post. "
              : "") +
        goal +
        " per reach was " +
        p.value.toFixed(2) +
        "% versus a typical " +
        p.baseline.toFixed(2) +
        "% for your " +
        p.format.toLowerCase() +
        " posts.",
      platform: platform.find((x) => x === p.network)!,
      post: results ? p.id : undefined,
      intent: "Grow",
      mode: "List",
      starterId: "follow-up",
    }));
  const saved = savedIdeas
    .filter(
      ({ data: d }) =>
        d.brandId === account && d.lines?.[0] && platform.includes(d.platform),
    )
    .slice(0, 9)
    .map(({ id, data: d }): PostIdea => ({
      title: d.lines[0],
      detail: d.caption.slice(0, 175) + (d.caption.length > 175 ? "…" : ""),
      origin: "Idea Bank",
      topic: d.lines[0],
      sourceId: id,
      platform: d.platform,
      mode: d.mode,
      intent: d.intent,
      offerId: d.offerId,
    }));
  const radar = trends
    .flatMap(({ id, data: d, createdAt }): PostIdea[] => {
      if (
        d.brandId !== account ||
        !d.lines?.[0] ||
        !platform.includes(d.platform) ||
        +now - +createdAt > 30 * 86400000
      )
        return [];
      const link = d.links?.find((url) => url.startsWith("https://"));
      if (!link) return [];
      return [
        {
          title: d.topic.slice(0, 110),
          topic: d.topic,
          detail: d.caption.slice(0, 175) + (d.caption.length > 175 ? "…" : ""),
          origin: "Trend Radar",
          platform: d.platform,
          mode: d.mode,
          intent: d.intent,
          sourceId: id,
          offerId: d.offerId,
          link,
        },
      ];
    })
    .slice(0, 6);
  const salesIdeas = offers.slice(0, 3).flatMap((o) =>
    [
      [
        "Who is " + o.name + " for?",
        "Describe a specific situation where your offer helps. Give someone a way to decide if it fits.",
      ],
      [
        "What happens after you choose " + o.name + "?",
        "Walk a buyer through the first step and answer one common question before inviting them to reach out.",
      ],
    ].map(([title, detail]): PostIdea => ({
      title,
      topic: title + "\n" + detail,
      detail,
      origin: "Your offer",
      offerId: o.id,
      platform: "Instagram",
      mode: "Teach",
      intent: "Sell",
    })),
  );
  const objections = brain.value?.useAI
    ? brain.value.objections
        .split(/\n+/)
        .map((x) => x.trim())
        .filter((x) => x.length >= 8)
        .slice(0, 3)
    : [];
  const responses = objections.map((objection): PostIdea => {
    const title = objection.slice(0, 100);
    const detail =
      "Answer this concern in the reader’s own language. Show one practical example and a limitation.";
    return {
      title,
      detail,
      topic: objection.slice(0, 1450) + "\n" + detail,
      origin: "Reader objection",
      platform: "Instagram",
      mode: "Teach",
      intent: "Brand",
    };
  });
  const questions = audienceIdeas(counts);
  const topics = pillarIdeas(profile.pillars);
  const stories = pillarIdeas(profile.pillars, true);
  const vault = storyIdeas(files.value ?? [], !!brain.value?.useAI);
  const suggestions = Array.from(
    {
      length: Math.max(
        vault.length,
        responses.length,
        questions.length,
        followUps.length,
        saved.length,
        topics.length,
        radar.length,
        salesIdeas.length,
      ),
    },
    (_, i) => [
      followUps[i],
      saved[i],
      questions[i],
      radar[i],
      vault[i],
      responses[i],
      topics[i],
      salesIdeas[i],
    ],
  )
    .flat()
    .filter(Boolean);
  const ideas = [...suggestions, ...stories, ...starterIdeas]
    .map((i) => ({ ...i }))
    .filter(
      (idea, i, all) => all.findIndex((x) => x.title === idea.title) === i,
    );
  const reasons = [
    { label: "Objection", items: objections, origin: "Reader objection" },
    {
      label: "Recent research",
      origin: "Trend Radar",
      items: radar.map((i) => i.title),
    },
    {
      label: "Strong past post",
      origin: "Follow-up",
      items: wins.map((w) => w.top.title),
    },
    {
      label: "Reader",
      items: [
        brain.value?.audience ||
          profile.audienceName ||
          profile.audienceSummary ||
          "",
      ],
    },
    { label: "Offer", origin: "Your offer", items: offers.map((o) => o.name) },
    {
      label: "Story vault",
      origin: "Story vault",
      items: vault.map((v) => v.topic),
    },
  ];
  for (const idea of ideas) idea.reasoning = explainIdea(idea, reasons);
  const plan = directorPlan({
    posts: scopedPosts,
    outcomes: results?.value,
    paid: new Set(sales.filter((g) => g.amount > 0).map((g) => g.post!.id)),
    ideas,
    activity: activity.items,
    decisions: feedback.value ?? [],
    zone: activity.zone,
    now,
    goal,
    canSell: offers.length > 0,
  });
  const cohort = postCohort(posts, month, results?.value ?? null, sales);
  const tracked = posts.filter(
    (p) => results?.value?.[p.id] || sales.some((g) => g.post?.id === p.id),
  );
  const chosen = posts.find((p) => p.id === params.post) ?? posts[0];
  const record = chosen && results?.value?.[chosen.id];
  return (
    <Shell active="/director">
      <FreshFeed snapshot={crypto.randomUUID()} />
      <div className={css.board} key={s.id + ":" + account}>
        <header className={css.heading}>
          <div>
            <div className="eyebrow">
              {active ? "@" + active.handle : "All accounts"} · Strategy
            </div>
            <h1>Content Director</h1>
            <p>
              Choose a day, see why a post fits, then draft a carousel or reel
              with three hooks.
            </p>
          </div>
          <Link className="button secondary small" href="/week#director">
            <CalendarDays size={17} aria-hidden />
            30-day planner
            <ArrowRight size={16} aria-hidden />
          </Link>
        </header>
        <Tools watch={!!watch} results={!!results} margin={!!ledger}>
          <Pane name="lab">
            <PostingProgress
              key={JSON.stringify([s.id, account, frequency.revision])}
              workspace={s.id}
              account={account ?? ""}
              scope={active ? "@" + active.handle : "All accounts"}
              zone={activity.zone}
              goals={frequency.value ?? {}}
              revision={frequency.revision}
              progress={postingProgress(
                now,
                activity.zone,
                goalActivity?.published ?? [],
                goalActivity?.planned ?? [],
              )}
            />
            <PostIdeas
              key={JSON.stringify([s.userId, s.id, account])}
              workspace={s.id}
              user={s.userId}
              account={account}
              ideas={ideas}
              plan={plan}
              revision={feedback.revision}
              ai={configured()}
              balance={balance}
              offers={offers.map(({ id, name }) => ({ id, name }))}
            />
          </Pane>
          <Pane name="experiments">
            <section className={css.lead}>
              <div className="eyebrow">Your next experiment · {goal}</div>
              {wins.length ? (
                wins.map(
                  ({ network, top, value, median, count, preferred }) => (
                    <article key={network}>
                      <h2>{top.title}</h2>
                      <p>
                        {value.toFixed(2)}% {goal.toLowerCase()} per reach
                        against a {median.toFixed(2)}% median across {count}{" "}
                        {network} posts. Try a{" "}
                        {preferred ?? "different opening"} with a new example
                        and compare the next result.
                      </p>
                      <Link href={"/week?post=" + top.id}>
                        Plan a follow-up →
                      </Link>
                    </article>
                  ),
                )
              ) : (
                <>
                  <h2>Start with a measurable experiment</h2>
                  <p>
                    Publish three posts about the same topic on one platform.
                    Try a different opening each time. We’ll highlight the
                    strongest result here if it beats the median.
                  </p>
                  <Link href="/performance">Check your post data →</Link>
                </>
              )}
              <p>
                Uses posts from the last 90 days with at least 100 reach and 24
                hours of history. Only above-median results appear.
              </p>
            </section>
            <section id="experiments" className="fields">
              <h2>Compare title styles</h2>
              <p className="hint">
                Median {goal.toLowerCase()} per 100 accounts reached. Compare
                titles on the same platform and format. For example, try three
                titles with a question and three without. Each post must be 1–90
                days old and reach at least 100 accounts. Change the goal in{" "}
                <a href="#brain">Brand Brain</a>.
              </p>
              {tests.length === 0 ? (
                <Link href="/performance">
                  Gather more comparable posts in Performance →
                </Link>
              ) : (
                <>
                  {tests.map((t) => (
                    <article key={t.label + t.name} className="panel fields">
                      <div className="eyebrow">{t.label}</div>
                      <strong>
                        With {t.name} · {t.a.toFixed(2)}% ({t.withCount} posts)
                      </strong>
                      <span>
                        Without · {t.b.toFixed(2)}% ({t.withoutCount} posts)
                      </span>
                      <p>
                        {t.status === "mixed"
                          ? "Earlier and recent posts disagree. Test both openings again."
                          : t.status === "early"
                            ? "Collect at least four posts in each group before choosing a direction."
                            : t.status === "uncertain"
                              ? "A single post could change the result. Test both openings again."
                              : t.status === "separated"
                                ? "These styles ran at different times. Alternate them in the same week."
                                : (t.status === "repeated"
                                    ? "The same pattern appeared in earlier and later posts. "
                                    : "") +
                                  "Try a title " +
                                  (t.a > t.b ? "with " : "without ") +
                                  t.name +
                                  "."}{" "}
                        Keep the topic, posting time and format similar for the
                        next pair.
                      </p>
                      <Link href={"/week?post=" + t.id}>
                        Plan a test from an example →
                      </Link>
                    </article>
                  ))}
                  <small>
                    These comparisons suggest experiments. Audience, timing and
                    subject can also explain the difference.
                  </small>
                </>
              )}
            </section>
          </Pane>
          <Pane name="dna">
            <DNAStudio
              key={JSON.stringify(scope)}
              {...scope}
              storage={JSON.stringify([s.userId, s.id, account])}
              label={active ? "@" + active.handle : "Unassigned drafts"}
              saved={training}
              edits={edits}
              counts={counts}
              goal={goal}
              learn={profile.learnEdits}
              results={formats.flatMap((kind) =>
                platform.map((network) => ({
                  kind,
                  network,
                  ...performanceEvidence(
                    scopedPosts,
                    goal,
                    now,
                    kind,
                    network,
                    results?.value,
                  ),
                })),
              )}
            />
          </Pane>
          <Pane name="quality">
            <Quality
              {...scope}
              key={JSON.stringify([s.id, account, policy.revision])}
              label={active ? "@" + active.handle : "Unassigned drafts"}
              initial={policy.rules}
              revision={policy.revision}
              candidates={cuts(edits, policy.rules.banned)}
            />
          </Pane>
          <Pane name="brain">
            <section id="brain">
              <h2>Brand Brain</h2>
              <Link className="blue" href="/guide#brain">
                Import from Infinite Creator Guide →
              </Link>
              {brain.guide && <GuideAnswers profile={brain.guide} />}
              {brain.previous && (
                <GuideAnswers profile={brain.previous} previous />
              )}
              {counts && (
                <details className="inset">
                  <summary>Recurring audience questions · 30 days</summary>
                  <p>
                    Counts use English phrases from distinct incoming
                    conversations. A conversation can match several topics.
                    Comment cues can miss context. No messages are sent to the
                    writer.
                  </p>
                  {!questions.length && (
                    <p>Topics appear after three separate conversations.</p>
                  )}
                  {questions.map((q) => (
                    <article key={q.title}>
                      <strong>{q.title}</strong>
                      <p>{q.detail}</p>
                      <CreateButton
                        seed={{
                          title: q.topic,
                          format: "Carousel",
                          intent: q.intent,
                        }}
                      >
                        Draft an answer
                      </CreateButton>
                    </article>
                  ))}
                </details>
              )}
              <p>
                Start with a customer phrase and a real story. Choose below
                whether Claude can use them in your drafts. All fields are
                optional.
              </p>
              <p className="hint">
                Shared by managers for{" "}
                {active ? "@" + active.handle : "unassigned drafts"}. These
                answers supplement{" "}
                <Link href="/onboarding">voice training</Link> and{" "}
                <Link href="/customers">customer profiles</Link>. Keep personal
                details out.
              </p>
              <details className="inset">
                <summary>
                  Draft feedback · {ratings.length} recent ratings
                </summary>
                <p>
                  Rate saved drafts in Editorial review. Guidance uses repeated
                  choices on different posts. Turn on Brand Brain sharing and
                  learning from edits to use these suggestions with Claude.
                  Drafts with a specific customer profile are excluded.
                </p>
                {["reel", "carousel"].map((kind) => (
                  <p key={kind}>
                    <strong>
                      {kind === "reel" ? "Reels" : "Carousels"} ·{" "}
                    </strong>
                    {tasteGuidance(ratings, kind, brain.value?.since).join(
                      " ",
                    ) || "No consistent preference yet."}
                    {editSignature(edits, kind).map((p) => (
                      <span key={p.instruction} style={{ display: "block" }}>
                        {p.instruction} · {p.count} of {p.total} edits that
                        changed this pattern{" "}
                        {muted.includes(p.id) ? "· Ignored" : ""}
                      </span>
                    ))}
                  </p>
                ))}
                {ratings.length > 0 && (
                  <details>
                    <summary>Review and correct ratings</summary>
                    <p>
                      Updating a rating replaces the earlier choice. Remove one
                      to exclude it from future guidance. Patterns from saved
                      edits are managed separately.
                    </p>
                    {ratings.map((row) => (
                      <div className="inset my-3" key={row.piece}>
                        <Link
                          className="blue"
                          href={
                            (row.kind === "reel" ? "/reels/" : "/carousels/") +
                            row.piece
                          }
                        >
                          {row.kind === "reel" ? "Reel" : "Carousel"} · version{" "}
                          {row.version} · {row.at.slice(0, 10)} →
                        </Link>
                        <p>
                          {row.traits.join(" · ") || "No tracked style traits"}
                          {row.removed?.length
                            ? " · Removed " + row.removed.join(", ")
                            : ""}
                        </p>
                        <Edit
                          {...scope}
                          revision={ratingStore.revision}
                          section="taste"
                        >
                          <input type="hidden" name="piece" value={row.piece} />
                          <label>
                            Rating
                            <select name="choice" defaultValue={row.choice}>
                              {ratingOptions
                                .filter(
                                  (o) =>
                                    o !== "Remember this edit" ||
                                    row.choice === o,
                                )
                                .map((o) => (
                                  <option key={o}>{o}</option>
                                ))}
                            </select>
                          </label>
                          <div className="actions-inline">
                            <button className="small">Update rating</button>
                            <button
                              name="remove"
                              value="1"
                              className="secondary small"
                            >
                              Remove rating
                            </button>
                          </div>
                        </Edit>
                      </div>
                    ))}
                  </details>
                )}
              </details>
              <Sources
                key={s.id + ":" + scope.account}
                {...scope}
                notes={files.value ?? []}
                revision={files.revision}
                enabled={!!brain.value?.useAI}
              />
              <Edit
                {...scope}
                section="brain"
                revision={brain.revision}
                label="Save Brand Brain"
              >
                <label>
                  Goal for post suggestions and title tests
                  <select name="goal" defaultValue={goal}>
                    {["Engagement", "Saves", "Shares"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <div className={css.grid}>
                  {prompts.map(([field, prompt, example]) => (
                    <label key={field}>
                      {prompt}
                      <textarea
                        name={field}
                        placeholder={example}
                        maxLength={500}
                        defaultValue={brain.value?.[field] ?? ""}
                      />
                    </label>
                  ))}
                </div>
                <h3>Creator research</h3>
                <label>
                  Patterns to test · shared with the writer only when Brand
                  Brain sharing is on
                  <textarea
                    name="research"
                    maxLength={1800}
                    defaultValue={brain.value?.research ?? ""}
                  />
                </label>
                {!!brain.value?.researchLinks?.length && (
                  <details>
                    <summary>
                      Reference posts · {brain.value.researchLinks.length}
                    </summary>
                    {brain.value.researchLinks.map(({ handle, url }, i) => (
                      <p key={i}>
                        <a
                          href={url}
                          className="blue"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          @{handle} ↗
                        </a>
                      </p>
                    ))}
                  </details>
                )}
                <Link className="blue" href="/guide#research">
                  Research creators →
                </Link>
                <h3>Design reference</h3>
                {brain.value?.guideDesign && (
                  <div className="inset">
                    <strong>
                      {brain.value.guideDesign.name} ·{" "}
                      {brain.value.guideDesign.fonts}
                    </strong>
                    <p>
                      {brain.value.guideDesign.palette.map((hex, i) => (
                        <span key={i}>
                          <span
                            style={{
                              display: "inline-block",
                              backgroundColor: hex,
                              width: 20,
                              height: 20,
                              border: "1px solid currentColor",
                              borderRadius: 5,
                              verticalAlign: "middle",
                            }}
                          />{" "}
                          {["Paper", "Ink", "Accent"][i]} {hex}{" "}
                        </span>
                      ))}
                    </p>
                    <Link className="blue" href="/settings/design">
                      Review active design →
                    </Link>
                  </div>
                )}
                <Link className="blue" href="/guide#visual">
                  Build a design system →
                </Link>
                <h3>Your writing style</h3>
                <Memory initial={brain.value} patterns={patterns} />
                <h3>How Claude uses these notes</h3>
                <label className="check">
                  <input
                    name="useAI"
                    type="checkbox"
                    defaultChecked={brain.value?.useAI}
                  />{" "}
                  Include these notes in future Claude writing requests for this
                  profile
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    name="autoOpenings"
                    defaultChecked={brain.value?.autoOpenings}
                  />
                  Adapt new openings as I edit
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    name="adaptCopy"
                    defaultChecked={brain.value?.adaptCopy}
                  />
                  Learn from changes to captions, pacing and closing lines
                </label>
                <details>
                  <summary>
                    Review learned writing habits · {habits.length}
                  </summary>
                  <p>
                    Studio compares your first and latest eligible drafts within
                    each format. Suggestions need at least three matching edits
                    across two thirds of the posts where you changed that part.
                    Up to three guide each new draft without a selected reader.
                    Your brief takes priority.
                  </p>
                  {habits.map((t) => (
                    <p className="inset" key={t.kind + t.id}>
                      <strong>
                        {t.kind === "reel" ? "Reel" : "Carousel"} · {t.count} of{" "}
                        {t.total}
                      </strong>{" "}
                      {t.note}
                    </p>
                  ))}
                  {["reel", "carousel"].flatMap((kind) =>
                    [...traits, ...rhythmTraits]
                      .filter(
                        (t) =>
                          habits.some(
                            (s) => s.kind === kind && s.id === t.id,
                          ) ||
                          editSignature(edits, kind).some(
                            (p) => p.id === kind + "." + t.id,
                          ) ||
                          muted.includes(kind + "." + t.id),
                      )
                      .map((t) => (
                        <label className="check" key={kind + t.id}>
                          <input
                            type="checkbox"
                            name="mute"
                            value={kind + "." + t.id}
                            defaultChecked={muted.includes(kind + "." + t.id)}
                          />
                          Ignore for {kind}s · {t.note}
                        </label>
                      )),
                  )}
                  <label className="check">
                    <input type="checkbox" name="restart" />
                    Start learning patterns again from new drafts when I save
                  </label>
                  <small>
                    Resets opening and writing patterns for this profile. Keeps
                    your drafts, explicit preferences and library.{" "}
                    {brain.value?.since &&
                      "Last reset " + brain.value.since.slice(0, 10)}
                  </small>
                </details>
                <p className="hint">
                  Enable the notes option, your choice of learning options and
                  edit learning in{" "}
                  <Link href="/onboarding">voice training</Link> to adapt future
                  drafts.
                </p>
                <details>
                  <summary>How opening suggestions work</summary>
                  <p>
                    For new drafts without a selected reader, Studio checks the
                    last 40 eligible pieces in this profile, comparing reels and
                    carousels separately. A technique must appear in at least
                    three edits and more than half of changed openings. Up to
                    two techniques guide Claude. Your written preferences take
                    priority. If your last three changes stop showing a habit,
                    Studio pauses it. Four consistent edits among the latest six
                    can establish a new habit. Ignoring a suggestion leaves any
                    text you added to Writing preferences in place.
                  </p>
                </details>
                {profile.learnEdits &&
                  brain.value?.useAI &&
                  brain.value?.autoOpenings && (
                    <div className="inset">
                      <strong>Current guidance</strong>
                      {["reel", "carousel"].map((kind) => (
                        <p key={kind}>
                          {kind === "reel" ? "Reels" : "Carousels"} ·{" "}
                          {patterns
                            .filter(
                              (p) =>
                                p.kind === kind &&
                                !p.muted &&
                                p.count * 2 > p.total,
                            )
                            .slice(0, 2)
                            .map((p) => p.note)
                            .join(" ") ||
                            "Waiting for a consistent editing pattern."}
                        </p>
                      ))}
                    </div>
                  )}
              </Edit>
              <details>
                <summary>Writing examples · {examples.length}</summary>
                <p>
                  Recent eligible edits for drafts without a specific customer.
                  Manage learning in{" "}
                  <Link href="/onboarding">voice training</Link>.
                </p>
                {examples.map((e, i) => (
                  <p key={i}>{e.copy.lines[0]}</p>
                ))}
              </details>
            </section>
          </Pane>
          {watch && (
            <Pane name="watch">
              <section id="watch">
                <h2>Competitor watchlist</h2>
                <p>
                  Paste a public Instagram or TikTok link and enter its views.
                  For typical views, use the creator’s recent posts of a similar
                  age. A result of 2× means twice their usual views.
                </p>
                {refs
                  .map((row, i) => ({ row, i }))
                  .sort(
                    (a, b) =>
                      b.row.views / b.row.baseline -
                      a.row.views / a.row.baseline,
                  )
                  .map(({ row: r, i }) => (
                    <article key={r.url}>
                      <div className="eyebrow">
                        {r.creator} · {r.network} ·{" "}
                        {(r.views / r.baseline).toFixed(2)}× baseline
                      </div>
                      <h3>
                        <a href={r.url} target="_blank" rel="noreferrer">
                          {r.title} ↗
                        </a>
                      </h3>
                      <p>
                        {r.views.toLocaleString("en-US")} views ·{" "}
                        {r.baseline.toLocaleString("en-US")} typical
                      </p>
                      <Link
                        href={
                          "/week?watch=" +
                          i +
                          "&version=" +
                          digest(
                            JSON.stringify([
                              s.id,
                              account,
                              watch.revision,
                              r.url,
                            ]),
                          )
                        }
                      >
                        Develop an original angle →
                      </Link>
                      <Edit
                        {...scope}
                        section="watch"
                        revision={watch.revision}
                      >
                        <button
                          className="secondary small"
                          name="remove"
                          value={r.url}
                        >
                          Remove source
                        </button>
                      </Edit>
                    </article>
                  ))}
                <details open={!refs.length}>
                  <summary>Add or update a post · {refs.length}/10</summary>
                  <Edit
                    {...scope}
                    section="watch"
                    revision={watch.revision}
                    label="Save comparison"
                  >
                    <div className={css.grid}>
                      <label>
                        Creator
                        <input
                          placeholder="@creator"
                          required
                          name="creator"
                          maxLength={64}
                        />
                      </label>
                      <label>
                        Platform
                        <select name="network">
                          {platform.map((n) => (
                            <option key={n}>{n}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Public post link
                        <input
                          placeholder="https://www.instagram.com/p/…"
                          required
                          type="url"
                          name="url"
                          maxLength={400}
                        />
                      </label>
                      <label>
                        Topic in your words
                        <input
                          name="title"
                          required
                          minLength={2}
                          maxLength={140}
                        />
                      </label>
                      <label>
                        Views
                        <input type="number" name="views" min="0" required />
                      </label>
                      <label>
                        Typical views
                        <input type="number" name="baseline" min="1" required />
                      </label>
                    </div>
                  </Edit>
                </details>
              </section>
            </Pane>
          )}
          {results && (
            <Pane name="results">
              <section id="results">
                <h2>Post revenue</h2>
                <p>
                  Choose a published post and enter cumulative results. Leave
                  optional fields empty for unknowns. Include qualified leads in
                  total leads. Linked Studio orders are automatic. Exclude them
                  from outside sales.
                </p>
                {signals.length > 0 && (
                  <div className="inset fields">
                    <h3>What to try next</h3>
                    {signals.map((s) => (
                      <p key={s.k}>
                        <strong>{s.label}</strong> · {s.rate.toFixed(1)}{" "}
                        {s.k === "actions"
                          ? "saves and shares"
                          : "qualified leads"}{" "}
                        per 1,000 reached across {s.n} posts.{" "}
                        {s.k === "actions"
                          ? "Adapt a useful example in this format and compare saves."
                          : "Try the same offer with a different opening and track qualified replies."}
                      </p>
                    ))}
                    <p className="hint">
                      Highest observed rates by platform and format over the
                      past 90 days. Requires at least three measured posts, each
                      a day old, and 300 total reach. This is a starting point
                      for a test.
                    </p>
                  </div>
                )}
                {leaders.length > 0 && (
                  <div className="inset fields">
                    <h3>Which posts brought in business?</h3>
                    <p className="hint">
                      Top five by linked orders, then bookings, outside sales
                      and leads. Totals reflect recorded activity to date. A
                      linked sale alone can’t prove what caused it.
                    </p>
                    {leaders.map(({ post, metrics: m, sales, tracked }) => (
                      <article key={post.id}>
                        <strong>{post.title}</strong>
                        <p>
                          {post.platform} · {post.reach.toLocaleString("en-US")}{" "}
                          reached · {post.saves} saves · {post.shares} shares ·{" "}
                          {m.orders} linked orders
                          {sales
                            .map(
                              (s) =>
                                " · " +
                                money(s.amount, s.currency) +
                                " " +
                                s.currency +
                                (post.reach > 0
                                  ? " (" +
                                    money(
                                      (s.amount * 1000) / post.reach,
                                      s.currency,
                                    ) +
                                    " per 1,000 reached)"
                                  : ""),
                            )
                            .join("")}
                        </p>
                        <p>
                          {tracked
                            ? m.leads +
                              " leads · " +
                              m.bookings +
                              " bookings · " +
                              money(m.external * 100) +
                              " outside sales" +
                              (post.reach > 0 && m.external
                                ? " (" +
                                  money((m.external * 100000) / post.reach) +
                                  " per 1,000 reached)"
                                : "")
                            : "Outside results not recorded"}
                        </p>
                        <div className="actions-inline">
                          <Link
                            className="blue"
                            href={"/director?post=" + post.id + "#results"}
                          >
                            Review results →
                          </Link>
                          <Link
                            className="blue"
                            href={"/week?post=" + post.id + "#campaign-topic"}
                          >
                            Plan a follow-up →
                          </Link>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
                <details open={!!params.month} className={css.month}>
                  <summary>Results by posting month · {month}</summary>
                  <form action="/director#results" className="actions-inline">
                    {chosen && (
                      <input type="hidden" name="post" value={chosen.id} />
                    )}
                    <label>
                      Publication month (UTC)
                      <input
                        type="month"
                        name="month"
                        defaultValue={month}
                        key={month}
                        required
                      />
                    </label>
                    <button className="secondary small">Show results</button>
                  </form>
                  <p>
                    {cohort.total} posts · {cohort.logged} with manual outcomes
                  </p>
                  {cohort.logged > 0 && (
                    <p>
                      {cohort.leads} leads · {cohort.bookings} bookings ·{" "}
                      {money(cohort.external)} outside sales
                    </p>
                  )}
                  {cohort.amounts.map(([currency, total]) => (
                    <p key={currency}>
                      {money(total, currency)} {currency} in linked Studio
                      orders
                    </p>
                  ))}
                  <small>
                    Matches paid Studio orders to the latest 200 posts by source
                    ID. Outcomes are cumulative, including orders paid later.
                    Each currency is separate.
                  </small>
                </details>
                {chosen ? (
                  <>
                    <form action="/director#results" className={css.load}>
                      <input type="hidden" name="month" value={month} />
                      <label>
                        Choose a post
                        <select
                          name="post"
                          key={chosen.id}
                          defaultValue={chosen.id}
                        >
                          {posts.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.title} ·{" "}
                              {p.published.toISOString().slice(0, 10)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button className="secondary small">Load post</button>
                    </form>
                    <Edit
                      key={chosen.id}
                      {...scope}
                      section="outcomes"
                      revision={results.revisions.get(chosen.id) ?? 0}
                      label="Save outcomes"
                    >
                      <input type="hidden" name="post" value={chosen.id} />
                      <strong>{chosen.title}</strong>
                      <div className={css.grid}>
                        {(
                          [
                            "leads",
                            "bookings",
                            "external",
                            "visits",
                            "subscribers",
                            "qualified",
                          ] as const
                        ).map((k) => (
                          <label key={k}>
                            {k === "external"
                              ? "Outside sales (USD)"
                              : k === "leads"
                                ? "Leads"
                                : k === "bookings"
                                  ? "Bookings"
                                  : k === "visits"
                                    ? "Profile visits (optional)"
                                    : k === "subscribers"
                                      ? "New subscribers (optional)"
                                      : "Qualified leads (optional)"}
                            <input
                              type="number"
                              required={[
                                "leads",
                                "bookings",
                                "external",
                              ].includes(k)}
                              name={k}
                              min={0}
                              step={k === "external" ? 0.01 : 1}
                              defaultValue={
                                record?.[k] ??
                                (["leads", "bookings", "external"].includes(k)
                                  ? 0
                                  : "")
                              }
                            />
                          </label>
                        ))}
                      </div>
                      {record && (
                        <button
                          className="secondary small"
                          name="remove"
                          value="1"
                        >
                          Remove manual outcomes
                        </button>
                      )}
                    </Edit>
                  </>
                ) : (
                  <Link href="/performance">
                    Import or add a published post →
                  </Link>
                )}
                {tracked.length > 0 && (
                  <details>
                    <summary>
                      Posts with recorded results · {tracked.length}
                    </summary>{" "}
                    {tracked.map((p) => {
                      const data = results.value?.[p.id];
                      return (
                        <article key={p.id}>
                          <h3>
                            <Link
                              href={
                                "/director?post=" +
                                p.id +
                                "&month=" +
                                month +
                                "#results"
                              }
                            >
                              {p.title}
                            </Link>
                          </h3>
                          {data && (
                            <p>
                              {data.visits !== undefined &&
                                data.visits + " profile visits · "}
                              {data.subscribers !== undefined &&
                                data.subscribers + " subscribers · "}
                              {data.qualified !== undefined &&
                                data.qualified + " qualified · "}
                              {data.leads} leads · {data.bookings} bookings ·{" "}
                              {money(data.external * 100)} outside sales
                            </p>
                          )}
                          {sales
                            .filter((g) => g.post?.id === p.id)
                            .map((g) => (
                              <p key={g.currency}>
                                {money(g.amount, g.currency)} · {g.count} Studio
                                orders
                              </p>
                            ))}
                        </article>
                      );
                    })}
                  </details>
                )}
              </section>
            </Pane>
          )}
          {ledger && (
            <Pane name="margin">
              <section id="margin">
                <h2>Client profitability</h2>
                <p>
                  Choose a month and load it before editing. Enter the client
                  fee, hours, hourly cost and expenses in USD. Save to see
                  estimated profit before taxes and overhead.
                </p>
                <form action="/director#margin" className={css.load}>
                  <label>
                    Reporting month
                    <input
                      name="month"
                      type="month"
                      required
                      defaultValue={month}
                    />
                  </label>
                  <button className="secondary small">Load month</button>
                </form>
                {profit && (
                  <h3>
                    {money(profit.profit)} profit ·{" "}
                    {profit.percent === null
                      ? "No fee"
                      : profit.percent.toFixed(1) + "% margin"}{" "}
                    · {money(profit.cost)} cost
                  </h3>
                )}
                <Edit
                  key={month}
                  {...scope}
                  section="costs"
                  revision={ledger.revision}
                  label="Save monthly costs"
                >
                  <strong>{month}</strong>
                  <input type="hidden" name="month" value={month} />
                  <label>
                    Delivery lead
                    <input
                      name="lead"
                      maxLength={70}
                      defaultValue={report?.lead}
                    />
                  </label>
                  <div className={css.grid}>
                    {(["fee", "hours", "hourly", "expenses"] as const).map(
                      (k, i) => (
                        <label key={k}>
                          {
                            [
                              "Client fee",
                              "Hours worked",
                              "Hourly cost",
                              "Other costs",
                            ][i]
                          }
                          <input
                            type="number"
                            required
                            name={k}
                            min={0}
                            step={0.01}
                            defaultValue={report?.[k] ?? 0}
                          />
                        </label>
                      ),
                    )}
                  </div>
                  {report && (
                    <button className="secondary small" name="remove" value="1">
                      Remove month
                    </button>
                  )}
                </Edit>
              </section>
            </Pane>
          )}
        </Tools>
      </div>
    </Shell>
  );
}
