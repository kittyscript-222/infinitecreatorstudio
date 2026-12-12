"use server";
import { responses } from "@/lib/brand";
import { context } from "@/lib/context";
import { content } from "@/lib/db/content";
import { requestSchema, check, draftSchema, styleSchema } from "@/lib/ai/model";
import { generate, configured } from "@/lib/ai/provider";
import { localDraft } from "@/lib/ai/local";
import { themes } from "@/lib/themes";
import { revalidatePath } from "next/cache";
import { z } from "zod";
export async function createDraft(
  id: string,
  data: unknown,
): Promise<{ error: string } | { result: string }> {
  const parsed = requestSchema.safeParse(data);
  if (!parsed.success)
    return { error: "Enter a topic between 2 and 1,800 characters." };
  const r = parsed.data;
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
  const brand = responses(p);
  if (!p.aboutEnabled) {
    brand.aboutHeadline = "";
    brand.aboutBody = "";
  }
  const offer = offers.find((o) => o.id === r.offerId);
  if ((r.offerId || r.intent === "Sell") && !offer)
    return { error: "Select an active offer before creating sales content." };
  const state = await db.reserve(r.key, r.kind, r.ai);
  if ("result" in state && state.result) return { result: state.result };
  if (!state.ready) return { error: state.error || "Request unavailable." };
  try {
    const examples = p.learnEdits
      ? (await db.examples()).map((x) => ({
          hook: x.copy.lines[0],
          caption: x.copy.caption,
        }))
      : [];
    const base = {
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
    console.warn(JSON.stringify({ event: "draft.failed", kind: r.kind }));
    return {
      error: r.ai
        ? "Generation failed. Credits were refunded. Try again or choose a template."
        : "Check your prompt length and profile, then retry.",
    };
  }
}
export async function archive(id: string, key: string) {
  const s = await context(id);
  await content(s.userId, id).archive(z.uuid().parse(key));
  revalidatePath("/overview");
}
export async function saveDraft(
  id: string,
  key: string,
  version: number,
  input: unknown,
) {
  const s = await context(id);
  const result = await content(s.userId, id).edit(
    z.uuid().parse(key),
    version,
    input,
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
