"use server";
import { spokenSlides } from "@/lib/ai/spoken";
import { formats } from "@/lib/radar";
import { currentAccount } from "@/lib/account";
import { library } from "@/lib/db/images";
import { responses } from "@/lib/brand";
import { context } from "@/lib/context";
import { content } from "@/lib/db/content";
import {
  requestSchema,
  check,
  draftSchema,
  styleSchema,
  kinds,
  paths,
} from "@/lib/ai/model";
import { generate, configured } from "@/lib/ai/provider";
import { localDraft } from "@/lib/ai/local";
import { themes } from "@/lib/themes";
import { revalidatePath } from "next/cache";
import { z } from "zod";
export async function listPhotos(workspace: string) {
  const s = await context(z.uuid().parse(workspace));
  return (await library(s.userId, s.id).list()).map(({ id, label }) => ({
    id,
    label,
  }));
}

export async function checkDraftRequest(id: string, key: string, kind: string) {
  const s = await context(id);
  const action = z.enum(kinds).parse(kind);
  const status = await content(s.userId, id).generationStatus(
    z.uuid().parse(key),
    action,
  );
  // Refresh the collection with the action result, before the user can open it.
  if (status.state !== "pending" && status.state !== "unknown")
    revalidatePath(paths[action]);
  return status;
}

export async function createDraft(
  id: string,
  data: unknown,
): Promise<{ error: string; pending?: boolean } | { result: string }> {
  const parsed = requestSchema.safeParse(data);
  if (!parsed.success)
    return { error: "Enter a topic between 2 and 1,800 characters." };
  const r = parsed.data;
  const account = (await currentAccount()).active?.id;
  if (r.account !== account)
    return { error: "Account changed. Reload before creating a draft." };
  const s = await context(id),
    db = content(s.userId, id);
  if (r.ai && !configured())
    return { error: "AI is not configured. Choose a template." };
  const [p, design, offers, source] = await Promise.all([
    s.profile(),
    s.design(),
    s.offers(),
    r.sourceId ? db.item(r.sourceId) : undefined,
  ]);
  if (r.sourceId && !source)
    return { error: "The source is no longer available." };
  if (account && source && source.data.brandId !== account)
    return {
      error: "Choose the source in its original account or All accounts.",
    };
  const brandId = account ?? source?.data.brandId;
  const brand = responses(p);
  if (!p.aboutEnabled) {
    brand.aboutHeadline = "";
    brand.aboutBody = "";
  }
  const offer = offers.find((o) => o.id === r.offerId);
  if ((r.offerId || r.intent === "Sell") && !offer)
    return { error: "Select an active offer before creating sales content." };
  if (
    r.kind === "carousel" &&
    r.spoken &&
    !r.ai &&
    !spokenSlides(
      r.topic,
      r.count - (p.aboutEnabled && p.aboutHeadline && p.aboutBody ? 2 : 1),
    )
  )
    return {
      error:
        "The transcript needs more space. Add slides, shorten long passages or select AI to condense it.",
    };
  const state = await db.reserve(r.key, r.kind, r.ai);
  if ("result" in state && state.result) return { result: state.result };
  if (!state.ready)
    return {
      error: state.error || "Request unavailable.",
      pending: state.pending,
    };
  try {
    const examples = p.learnEdits
      ? (await db.examples(brandId)).map((x) => ({
          hook: x.copy.lines[0],
          caption: x.copy.caption,
        }))
      : [];
    const base = {
      brandId,
      parentId: source?.id,
      kind: r.kind,
      intent: r.intent,
      platform: r.platform,
      mode: r.mode,
      source: r.ai
        ? "Anthropic"
        : r.kind === "trend"
          ? "Local research prompt"
          : "Guided template",
      links: [],
      topic: r.topic,
      offerId: r.offerId,
      reader: p.audienceName || p.audienceSummary || "",
      duration: 30,
      style: styleSchema.parse({
        fonts: design?.fonts ?? themes[0].fonts,
        palette: design?.palette ?? themes[0].palette,
        alignment: "left",
        size: 86,
      }),
    };
    const draft = r.ai
      ? await generate(r, base, {
          format: r.formatId
            ? formats.find((f) => f.id === r.formatId)
            : undefined,
          brand,
          includeAbout: p.aboutEnabled && r.kind === "carousel",
          outline: source && {
            lines: source.data.lines,
            caption: source.data.caption,
            angle: source.data.angle,
          },
          offer: offer && {
            name: offer.name,
            details: offer.details,
            price: offer.price / 100,
            currency: offer.currency,
          },
          examples,
          design: design?.systemText,
        })
      : {
          ...base,
          ...localDraft(r, p, offer?.name, examples[0]?.hook, source?.data),
        };
    const value = draftSchema.parse(draft);
    const issue = check(value);
    if (issue) {
      await db.finish(r.key);
      return { error: issue + " Check your topic and profile examples." };
    }
    const result = await db.finish(r.key, value);
    if (!result) return { error: "Request expired. Try again." };
    console.info(
      JSON.stringify({
        event: "draft.created",
        kind: r.kind,
        source: base.source,
      }),
    );
    revalidatePath("/overview");
    return { result };
  } catch {
    await db.finish(r.key);
    // A committed save can outlive a dropped database response or a cache
    // invalidation error. Report the recorded outcome before promising a refund.
    const recorded = await db.generationStatus(r.key, r.kind);
    if (recorded.state === "done") return { result: recorded.result };
    if (recorded.state !== "failed")
      return {
        pending: true,
        error: "Check the draft status before trying again.",
      };
    console.warn(JSON.stringify({ event: "draft.failed", kind: r.kind }));
    return {
      error: r.ai
        ? "Generation failed. Credits were refunded. Try again or choose a template."
        : "Check your prompt length and profile, then retry.",
    };
  }
}
export async function saveDraft(
  id: string,
  key: string,
  version: number,
  input: unknown,
  scheduledFor: Date | null,
) {
  const s = await context(id);
  const result = await content(s.userId, id).edit(
    z.uuid().parse(key),
    version,
    input,
    z.date().nullable().parse(scheduledFor),
  );
  revalidatePath("/overview");
  return result;
}
export async function clearExamples(id: string) {
  const s = await context(id);
  if (s.role === "member") throw Error("Owner or admin required");
  await content(s.userId, id).reset();
  revalidatePath("/settings/design");
}
