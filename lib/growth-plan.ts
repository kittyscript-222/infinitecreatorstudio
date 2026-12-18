import type { Brain, Outcomes } from "./intelligence";
import type { Post } from "./week";
import { similarTopic } from "./topic-signals";

export type Commercial = {
  leads: number;
  bookings: number;
  external: number;
  orders: number;
};
export type GrowthPost = Post & { intent: string };
const day = 86400000;
export function growthPlan(
  posts: GrowthPost[],
  results: Record<string, Commercial>,
  goal: Brain["goal"],
  now: Date,
  offer?: { name: string; id: string; avatarId: string | null },
) {
  const recent = posts
    .filter((p) => +p.published <= +now && +p.published >= +now - day * 90)
    .sort((a, b) => +b.published - +a.published);
  const last = recent.slice(0, 6);
  const gap =
    offer && last.length >= 5 && last.every((p) => p.intent !== "Sell");
  const eligible = recent.filter(
    (p) => +p.published <= +now - day && p.reach >= 100,
  );
  const measure = (p: Post) =>
    (100 *
      (goal === "Saves"
        ? p.saves
        : goal === "Shares"
          ? p.shares
          : p.likes + p.comments + p.shares + p.saves)) /
    p.reach;
  const candidates = eligible
    .flatMap((p) => {
      if (
        recent.some(
          (other) =>
            other.id !== p.id &&
            +other.published > +now - 14 * day &&
            similarTopic(p.title, other.title),
        )
      )
        return [];
      const peers = eligible
        .filter(
          (q) =>
            q.id !== p.id && p.format === q.format && p.platform === q.platform,
        )
        .map(measure)
        .sort((a, b) => a - b);
      const baseline =
        (peers[Math.floor(peers.length / 2)] +
          peers[Math.floor((peers.length - 1) / 2)]) /
        2;
      const r = results[p.id];
      const proof = r?.orders
        ? "tracked orders"
        : r?.bookings
          ? "recorded bookings"
          : r?.external
            ? "reported sales"
            : r?.leads
              ? "recorded leads"
              : "";
      const lift =
        peers.length >= 4
          ? ((measure(p) - baseline) * p.reach) / (p.reach + 250)
          : 0;
      if (!proof && lift <= 0) return [];
      return [
        {
          p,
          proof,
          lift,
          baseline,
          n: peers.length,
          priority:
            r?.orders || r?.bookings || r?.external ? 2 : r?.leads ? 1 : 0,
        },
      ];
    })
    .sort((a, b) => b.priority - a.priority || b.lift - a.lift);
  const pick = candidates[0];
  if (gap && offer)
    return {
      heading: "Show who your offer helps",
      why:
        "None of your last " +
        last.length +
        " posts in 90 days focused on a sale.",
      test: "Track qualified replies and bookings over the next week.",
      seed: {
        title:
          "Who is " +
          offer.name +
          " right for? Show one problem it solves, what to expect and how to take the next step.",
        intent: "Sell",
        offerId: offer.id,
        avatarId: offer.avatarId,
        format: "Carousel" as const,
      },
    };
  if (!pick) return;
  const { p, proof, n, baseline } = pick;
  const format = p.format.toLowerCase().includes("carousel")
    ? ("Reel" as const)
    : ("Carousel" as const);
  return {
    heading: "Turn “" + p.title + "” into a " + format.toLowerCase(),
    why: proof
      ? "This post has " +
        proof +
        ". Answer a follow-up question about the same topic."
      : goal +
        " per reach was " +
        measure(p).toFixed(2) +
        "% against a " +
        baseline.toFixed(2) +
        "% median for " +
        n +
        " other " +
        p.platform +
        " " +
        p.format.toLowerCase() +
        " posts.",
    test: proof
      ? "Compare outcomes after a week. Keep the audience and next step consistent."
      : "Check " +
        goal.toLowerCase() +
        " per reach after seven days. Try changing only the format.",
    seed: {
      title:
        p.title +
        " — " +
        (format === "Reel"
          ? "Demonstrate one example on camera, then explain the takeaway."
          : "Break the example into steps readers can save."),
      intent: p.intent,
      platform: p.platform,
      format,
    },
    source: p.id,
  };
}

export function commercialRows(
  posts: Post[],
  results: Outcomes,
  orders: { post?: Post; currency: string; amount: number; count: number }[],
) {
  return posts.map((post) => {
    const sales = orders.filter((o) => o.post?.id === post.id);
    const outcome = results[post.id];
    return {
      post,
      tracked: !!outcome,
      sales,
      metrics: {
        leads: outcome?.leads ?? 0,
        bookings: outcome?.bookings ?? 0,
        external: outcome?.external ?? 0,
        orders: sales.reduce((n, s) => n + s.count, 0),
      },
    };
  });
}

// Compare only posts with a recorded denominator. Keep acquisition separate
// from engagement and report each currency independently.
export function formatSignals(posts: Post[], outcomes: Outcomes, now: Date) {
  const groups = new Map<
    string,
    {
      n: number;
      reach: number;
      actions: number;
      tracked: number;
      measured: number;
      qualified: number;
    }
  >();
  for (const p of posts) {
    const age = +now - +p.published;
    if (age < day || age > 90 * day || p.reach <= 0) continue;
    const key = p.platform + " · " + p.format;
    const row = groups.get(key) ?? {
      n: 0,
      reach: 0,
      actions: 0,
      tracked: 0,
      measured: 0,
      qualified: 0,
    };
    row.n++;
    row.reach += p.reach;
    row.actions += p.shares + p.saves;
    const q = outcomes[p.id]?.qualified;
    if (q !== undefined) {
      row.tracked++;
      row.measured += p.reach;
      row.qualified += q;
    }
    groups.set(key, row);
  }
  return (["actions", "qualified"] as const).flatMap((k) => {
    const matches = [...groups.entries()]
      .flatMap(([label, r]) => {
        const n = k === "actions" ? r.n : r.tracked,
          reach = k === "actions" ? r.reach : r.measured;
        return n >= 3 && reach >= 300
          ? [{ label, n, rate: (1000 * r[k]) / reach, k }]
          : [];
      })
      .sort((a, b) => b.rate - a.rate);
    const best = matches[0];
    return best && best.rate > 0 && best.rate !== matches[1]?.rate
      ? [best]
      : [];
  });
}
