import { commercialSignals } from "@/lib/db/commercial";
import FreshFeed from "./fresh-feed";
import { evidence } from "@/lib/intelligence";
import Breakout from "./trends/breakout";
import { intelligence } from "@/lib/db/intelligence";
import { workspaceLimits } from "@/lib/db/tier";
import Signals from "./trends/signals";
import { customerProfiles } from "@/lib/db/customers";
import { choices } from "@/lib/customers";
import { kitFor } from "@/lib/kit";
import { ideaBank } from "@/lib/db/idea-bank";
import Link from "next/link";
import { radarExample, topicalExamples } from "@/lib/radar-topics";
import { currentAccount } from "@/lib/account";
import { sceneKey } from "@/lib/scene-config";
import QuickCut from "./quick-cut";
import { planning } from "@/lib/db/planning";
import { context } from "@/lib/context";
import { content } from "@/lib/db/content";
import { configured } from "@/lib/ai/provider";
import { type Kind, intents, platform } from "@/lib/ai/model";
import Shelf from "./shelf";
import Shell from "@/app/shell";
import { paths } from "@/lib/ai/model";
import { notFound } from "next/navigation";
import { z } from "zod";
const intros = {
  trend: [
    "01 · Research",
    "What is working in your niche right now",
    "Explore formats across platforms and choose a goal for each post. Grow your audience, build your brand, or make a sale.",
  ],
  idea: [
    "01 · Research",
    "Ready to re-create",
    "Choose a reader and a job for each idea. Build it as a carousel or a talking head script.",
  ],
  carousel: [
    "02 · Create",
    "Carousel Studio",
    "Speak or type your idea. Choose 6–10 slides, then edit the draft and export your images.",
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
  opening,
  example,
  hook,
}: {
  kind: Kind;
  from?: string;
  expand?: string;
  opening?: string;
  example?: string;
  hook?: string;
}) {
  const account = (await currentAccount()).active?.id;
  const s = await context(),
    db = content(s.userId, s.id);
  const [items, p, offers, source, ledger, design, saved, people, measured] =
    await Promise.all([
      db.list(kind, 50, account),
      s.profile(),
      s.offers(),
      from && z.uuid().safeParse(from).success ? db.item(from) : null,
      db.ledger(),
      kind === "carousel" ? kitFor(s.id, account) : null,
      kind === "trend" ? ideaBank(s.userId, s.id, account).keys() : [],
      kind === "trend" ? [] : customerProfiles(s.userId, s.id).list(),
      kind === "trend" ? planning(s.userId, s.id).stats(account) : [],
    ]);
  const now = Date.now();
  const radarPosts = measured.filter(
    (post) =>
      (account ||
        (!post.sourceConnection &&
          (!post.external ||
            post.external.startsWith("recorded:workspace:")))) &&
      +post.published <= now &&
      +post.published >= now - 90 * 86400000,
  );
  const watch =
    kind === "trend" &&
    s.role !== "member" &&
    (await workspaceLimits(s.userId, s.id)).automatic
      ? (await intelligence(s.userId, s.id, account).watch.read()).value
      : undefined;
  const commercial = await commercialSignals(s, account, radarPosts);
  const winner = expand
    ? (
        await planning(s.userId, s.id).stats(
          account,
          z.uuid().safeParse(expand).data,
        )
      ).find((row) => row.id === expand)
    : undefined;
  if (expand && (!winner || from)) notFound();
  if (from && (!source || (account && source.data.brandId !== account)))
    notFound();
  const format =
    !from && !expand && example ? radarExample(example, p.pillars) : undefined;
  if (example?.startsWith("angle-") && !format && !from && !expand)
    return (
      <Shell active={paths[kind]}>
        <h1>This topic has changed</h1>
        <Link className="blue" href="/trends">
          Choose another angle in Trend Radar →
        </Link>
      </Shell>
    );
  const index = hook === "1" ? 1 : hook === "2" ? 2 : 0;
  const trend = source?.data.kind === "trend" ? source.data : undefined;
  const brief = winner
    ? {
        topic: winner.title,
        intent: z.enum(intents).catch("Grow").parse(winner.intent),
        platform: z.enum(platform).catch("Instagram").parse(winner.platform),
        description:
          "Build a fresh angle on this post while keeping its audience and goal.",
      }
    : source?.data.kind === "idea"
      ? {
          topic:
            hook === "0" || hook === "1" || hook === "2"
              ? source.data.variants[index]
              : source.data.lines[0],
          intent: source.data.intent,
          platform: source.data.platform,
          description: source.data.caption,
          formatId: source.data.parentId
            ? undefined
            : source.data.radarKey?.split(":")[0],
        }
      : format
        ? {
            formatId: format.id,
            topic: format.hooks[index],
            platform: format.platform,
            intent: format.intent,
            description: format.description,
          }
        : trend
          ? {
              topic: (trend.links.length ? trend.lines : trend.variants)[index],
              platform: trend.platform,
              intent: trend.intent,
              description: trend.caption,
            }
          : undefined;
  const [section, title, description] = intros[kind];
  return (
    <Shell active={paths[kind]}>
      {kind === "trend" && <FreshFeed snapshot={crypto.randomUUID()} />}
      <div className="eyebrow">{section}</div>
      <h1>{title}</h1>
      <p>{description}</p>
      {kind === "reel" && !source && (
        <>
          <div className="actions-inline my-5">
            <a className="button secondary" href="#script">
              Write a script ↓
            </a>
            <a className="blue" href="#recent">
              View scripts
            </a>
          </div>
          <QuickCut
            account={account}
            key={s.userId + s.id + (account ?? "")}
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
      {kind === "idea" && (
        <Link className="blue" href="/ideas">
          ← Back to Idea Bank
        </Link>
      )}
      {kind === "trend" && (
        <>
          <Breakout posts={radarPosts} watch={watch ?? []} />
          <Signals posts={measured} />
        </>
      )}
      <Shelf
        openingKey={
          !from && !example && z.uuid().safeParse(opening).success
            ? opening
            : undefined
        }
        post={winner?.id}
        design={kind === "carousel" ? design?.design : undefined}
        saved={saved}
        topical={kind === "trend" ? topicalExamples(p.pillars) : []}
        history={radarPosts.map((post) => {
          const m = commercial[post.id];
          return {
            title: post.title,
            platform: post.platform,
            recent: now - +post.published <= 14 * 86400000,
            converted: !!(m?.orders || m?.external || m?.bookings),
            lead: !!m?.leads,
          };
        })}
        winners={evidence(radarPosts, "Engagement", new Date()).map(
          (w) => w.top.title,
        )}
        brief={brief}
        userId={s.userId}
        winner={winner?.title}
        account={account}
        key={
          s.id +
          (account || "all") +
          (from || expand || example || "") +
          (hook ?? "original") +
          (opening ?? "") +
          s.userId
        }
        id={s.id}
        role={s.role}
        kind={kind}
        items={items}
        customers={choices(people)}
        offers={offers.map((o) => ({
          name: o.name,
          id: o.id,
          avatarId: o.avatarId,
        }))}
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
