import { workspaceLimits } from "./tier";
import { intelligence } from "./intelligence";
import { store } from "../commerce/store";
import type { Post } from "../week";
import { commercialRows } from "../growth-plan";

// Return only per-post counts for the active brand. No buyer or invoice fields.
export async function commercialSignals(
  s: { userId: string; id: string; role: string },
  account: string | undefined,
  posts: Post[],
) {
  if (
    !posts.length ||
    s.role === "member" ||
    !(await workspaceLimits(s.userId, s.id)).automatic
  )
    return {};
  const [results, linked] = await Promise.all([
    intelligence(s.userId, s.id, account).outcomesFor(posts.map((p) => p.id)),
    linkedSales(s.userId, s.id, posts),
  ]);
  return Object.fromEntries(
    commercialRows(posts, results.value ?? {}, linked).map((r) => [
      r.post.id,
      r.metrics,
    ]),
  );
}

export async function linkedSales(userId: string, id: string, posts: Post[]) {
  const index = new Map(posts.map((p) => [p.id, p]));
  const orders = await store(userId, id).byPost([...index.keys()]);
  return orders.flatMap((o) => {
    const post = index.get(o.post);
    return post
      ? [{ post, count: o.n, currency: o.currency, amount: Number(o.amount) }]
      : [];
  });
}
