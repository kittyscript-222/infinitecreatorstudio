import { cache } from "react";
import { accountKits } from "./db/kits";
import { context } from "./context";
import { designSchema, templates } from "./design";

export const kitFor = cache(async (workspace: string, account?: string) => {
  const s = await context(workspace);
  const [base, { kit, revision }] = await Promise.all([
    s.design(),
    accountKits(s.userId, s.id, account).read(),
  ]);
  const fallback = designSchema.safeParse(base).data ?? templates[0];
  return { kit, revision, design: kit?.design ?? fallback, fallback };
});
