import { currentAccount } from "@/lib/account";
import { sceneKey } from "@/lib/scene-config";
import QuickCut from "./quick-cut";
import { planning } from "@/lib/db/planning";
import { context } from "@/lib/context";
import { content } from "@/lib/db/content";
import { configured } from "@/lib/ai/provider";
import type { Kind } from "@/lib/ai/model";
import Shelf from "./shelf";
import Shell from "@/app/shell";
import { paths } from "@/lib/ai/model";
import { notFound } from "next/navigation";
import { z } from "zod";
const intros = {
  trend: [
    "01 · Research",
    "What is working in your niche right now",
    "Compare your own caption samples or run a sourced web search when connected. Review the evidence before turning a topic into a post.",
  ],
  idea: [
    "01 · Research",
    "Ready to re-create",
    "Choose a reader and a job for each idea. Build it as a carousel or a talking head script.",
  ],
  carousel: [
    "02 · Create",
    "Built in your design system",
    "Start with a story, lesson or list. Edit individual slides and download the finished set.",
  ],
  reel: [
    "02 · Create",
    "Reel Studio",
    "Edit footage on your device or build a timed script for your next recording.",
  ],
};
export default async function Collection({
  kind,
  from,
  expand,
}: {
  kind: Kind;
  from?: string;
  expand?: string;
}) {
  const account = (await currentAccount()).active?.id;
  const s = await context(),
    db = content(s.userId, s.id);
  const [items, p, offers, source, ledger] = await Promise.all([
    db.list(kind, 50, account),
    s.profile(),
    s.offers(),
    from && z.uuid().safeParse(from).success ? db.item(from) : null,
    db.ledger(),
  ]);
  const winner = expand
    ? (await planning(s.userId, s.id).stats()).find((row) => row.id === expand)
    : undefined;
  if (expand && !winner) notFound();
  if (from && !source) notFound();
  const [section, title, description] = intros[kind];
  return (
    <Shell active={paths[kind]}>
      <div className="eyebrow">{section}</div>
      <h1>{title}</h1>
      <p>{description}</p>
      {kind === "reel" && !source && (
        <>
          <QuickCut
            key={s.userId + s.id}
            workspace={s.id}
            userId={s.userId}
            cloudScenes={s.role !== "member" && !!sceneKey()}
            transcription={
              s.role !== "member" &&
              process.env.REEL_TRANSCRIPTION === "true" &&
              !!process.env.OPENAI_API_KEY
            }
          />
          <h2 id="script">Start with a script</h2>
        </>
      )}
      <Shelf
        winner={winner?.title}
        account={account}
        key={s.id + (account || "all") + (from || expand || "")}
        id={s.id}
        role={s.role}
        kind={kind}
        items={items}
        offers={offers.map((o) => ({ name: o.name, id: o.id }))}
        sourceId={source?.id}
        seed={source?.data}
        reader={p.audienceName || p.audienceSummary || ""}
        pillars={p.pillars ?? []}
        balance={ledger.balance}
        ai={configured()}
      />
    </Shell>
  );
}
