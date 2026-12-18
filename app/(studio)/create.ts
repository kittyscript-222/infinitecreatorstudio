"use server";
import { creativeBrief, editSignature } from "@/lib/creative-brief";
import { fromBrand } from "@/lib/customers";
import { tasteGuidance } from "@/lib/creator-taste";
import { fingerprint, commonQuestion, guidanceFor } from "@/lib/creative-dna";
import { performanceEvidence } from "@/lib/dna-evidence";
import { inbox } from "@/lib/db/inbox";
import { quality, type Audit } from "@/lib/db/quality";
import { QualityBlock, ruleIssue, standard } from "@/lib/writing-rules";
import { starterIdeas } from "@/lib/post-ideas";
import { draftHooks } from "@/lib/draft-hooks";
import { openingIssue, keepOpening } from "@/lib/creative-transfer";
import { findSources, writingGuidance } from "@/lib/creative-memory";
import { compatibleExperiment, learnedOpenings } from "@/lib/voice-patterns";
import { writingTest } from "@/lib/editorial-lab";
import { guidance } from "@/lib/intelligence";
import { intelligence } from "@/lib/db/intelligence";
import { planning } from "@/lib/db/planning";
import { feedback as creatorFeedback } from "@/lib/db/feedback";
import { learningFocus } from "@/lib/strategy";
import { track } from "@/lib/trace";

import { reportFailure } from "@/lib/failures";
import { experiments } from "@/lib/follow-up";
import { spokenSlides } from "@/lib/ai/spoken";
import { radarExample } from "@/lib/radar-topics";
import { currentAccount } from "@/lib/account";
import { library } from "@/lib/db/images";
import { customerProfiles } from "@/lib/db/customers";
import {
  targetId,
  choices,
  withCustomer,
  customerGuidance,
} from "@/lib/customers";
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
import { localDraft, OutlineTooLong } from "@/lib/ai/local";
import { kitFor } from "@/lib/kit";
import { revalidatePath } from "next/cache";
import { z } from "zod";
export async function listPhotos(workspace: string) {
  return track("action.create.listPhotos", async () => {
    const s = await context(z.uuid().parse(workspace));
    return (await library(s.userId, s.id).list()).map(({ id, label }) => ({
      id,
      label,
    }));
  });
}

export async function checkDraftRequest(id: string, key: string, kind: string) {
  return track("action.create.checkDraftRequest", async () => {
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
  });
}

export async function createDraft(
  id: string,
  data: unknown,
): Promise<{ error: string; pending?: boolean } | { result: string }> {
  return track("action.create.createDraft", async () => {
    const parsed = requestSchema.safeParse(data);
    if (!parsed.success)
      return { error: "Enter a topic between 2 and 1,800 characters." };
    const r = parsed.data;
    if (
      r.starterId &&
      ((!starterIdeas.some((s) => s.starterId === r.starterId) &&
        r.starterId !== "follow-up") ||
        (r.kind !== "carousel" && r.kind !== "reel") ||
        r.count !== 6 ||
        r.intent !==
          (starterIdeas.find((s) => s.starterId === r.starterId)?.intent ??
            "Grow") ||
        r.sourceId ||
        r.opening ||
        r.spoken ||
        r.rewrite ||
        r.weekIndex !== undefined ||
        r.direction !== undefined ||
        r.campaignAngle !== undefined ||
        r.formatId ||
        r.story ||
        r.reference ||
        r.focus)
    )
      return { error: "Choose a current post idea and try again." };
    if (r.opening !== undefined) {
      if (
        !["reel", "carousel"].includes(r.kind) ||
        r.sourceId ||
        r.rewrite ||
        r.spoken ||
        r.focus ||
        r.formatId ||
        r.weekIndex !== undefined ||
        r.direction !== undefined ||
        r.campaignAngle !== undefined ||
        r.story ||
        r.reference
      )
        return { error: "Use a fixed opening on a fresh carousel or reel." };
      const error = openingIssue(r.opening);
      if (error) return { error };
    }
    const selected = (await currentAccount()).active;
    const account = selected?.id;
    if (r.account !== account)
      return { error: "Account changed. Reload before creating a draft." };
    const s = await context(id),
      db = content(s.userId, id);
    if (r.ai && !configured())
      return { error: "AI is not configured. Choose a template." };
    const [profile, defaults, offers, source] = await Promise.all([
      s.profile(),
      kitFor(id, account),
      s.offers(),
      r.sourceId ? db.item(r.sourceId) : undefined,
    ]);
    if (r.sourceId && !source)
      return { error: "The source is no longer available." };
    if (account && source && source.data.brandId !== account)
      return {
        error: "Choose the source in its original account or All accounts.",
      };
    if (
      r.rewrite &&
      (!source ||
        !r.ai ||
        source.kind !== r.kind ||
        !["reel", "carousel"].includes(r.kind) ||
        source.version !== r.rewrite.version)
    )
      return {
        error: "This version changed. Reload the draft to see the latest copy.",
      };
    const brandId = account ?? source?.data.brandId;
    const { design, kit } =
      !account && brandId && s.role !== "member"
        ? await kitFor(id, brandId)
        : defaults;
    const offer = offers.find((o) => o.id === r.offerId);
    const avatarId =
      r.kind === "trend"
        ? undefined
        : targetId(r.avatarId, source?.data.avatarId, offer?.avatarId);
    const customer = avatarId
      ? await customerProfiles(s.userId, id).get(avatarId)
      : undefined;
    if (avatarId && !customer)
      return {
        error: "This customer profile is unavailable. Choose another reader.",
      };
    const p = withCustomer(
      {
        ...profile,
        audienceName: kit?.reader || profile.audienceName,
        voiceSummary: kit?.voice || profile.voiceSummary,
        voiceSamples: kit?.voice ? "" : profile.voiceSamples,
      },
      customer,
    );
    const brand = responses(p);
    if (!p.aboutEnabled) {
      brand.aboutHeadline = "";
      brand.aboutBody = "";
    }

    if ((r.offerId || r.intent === "Sell") && !offer)
      return { error: "Select an active offer before creating sales content." };
    if (
      (r.kind === "carousel" || r.kind === "reel") &&
      r.spoken &&
      !r.ai &&
      !spokenSlides(
        r.topic,
        r.kind === "reel"
          ? 4
          : r.count -
              (p.aboutEnabled && p.aboutHeadline && p.aboutBody ? 2 : 1),
      )
    )
      return {
        error:
          "The transcript needs more space. Add slides, shorten long passages or select AI to condense it.",
      };
    const isPost = r.kind === "reel" || r.kind === "carousel";
    const policy = isPost
      ? await quality(s.userId, id, brandId).read()
      : { revision: 0, rules: standard };
    if (r.opening) {
      const conflict = ruleIssue(
        {
          kind: r.kind,
          lines: [r.opening],
          caption: "",
          variants: [],
          intent: "Grow",
        },
        policy.rules,
      );
      if (conflict) return { error: conflict + " Update your fixed opening." };
    }
    let audit: Audit | undefined;
    const state = await db.reserve(r.key, r.kind, r.ai);
    if ("result" in state && state.result) return { result: state.result };
    if (!state.ready)
      return {
        error: state.error || "Request unavailable.",
        pending: state.pending,
      };
    try {
      const priorResearch =
        r.ai && r.kind === "trend"
          ? (await db.list("trend", 50, account)).filter(
              ({ data, createdAt }) =>
                data.brandId === account &&
                data.platform === r.platform &&
                data.topic.trim().toLowerCase() === r.topic.toLowerCase() &&
                data.links.length &&
                +createdAt >= Date.now() - 30 * 86400000,
            )
          : [];
      const writing = r.ai && r.kind !== "trend";
      const memory =
        writing && s.role !== "member"
          ? (await intelligence(s.userId, id, brandId).brain.read()).value
          : null;
      const personal = intelligence(s.userId, id, brandId);
      const preferences =
        writing &&
        isPost &&
        memory?.useAI &&
        p.learnEdits &&
        !avatarId &&
        !r.rewrite &&
        brandId === account
          ? tasteGuidance(
              (await personal.taste.read()).value ?? [],
              r.kind,
              memory.since,
            )
          : [];
      const training =
        writing &&
        isPost &&
        s.role !== "member" &&
        !avatarId &&
        !r.opening &&
        !r.rewrite &&
        brandId === account
          ? await personal.dna.read()
          : null;
      const dna = training?.value?.enabled ? training.value : null;
      const edits =
        (dna || memory?.useAI) &&
        p.learnEdits &&
        !avatarId &&
        !r.rewrite &&
        (dna || memory?.adaptCopy || memory?.autoOpenings)
          ? await personal.openings(memory?.since, !!dna)
          : [];
      const sources = memory?.useAI
        ? findSources((await personal.files.read()).value ?? [], r.topic).map(
            ({ category, text }) => ({ category, text }),
          )
        : undefined;
      const sample =
        writing &&
        p.learnEdits &&
        !r.rewrite &&
        !r.opening &&
        !r.sourceId &&
        (r.kind === "reel" || r.kind === "carousel")
          ? (await planning(s.userId, id).stats(brandId)).filter(
              (post) =>
                brandId ||
                (!post.sourceConnection &&
                  (!post.external ||
                    post.external.startsWith("recorded:workspace:"))),
            )
          : undefined;
      const focus =
        r.focus ??
        (r.ai &&
        p.learnEdits &&
        !r.rewrite &&
        !r.opening &&
        !r.sourceId &&
        (r.kind === "carousel" || r.kind === "reel")
          ? learningFocus(sample ?? [], r.platform, r.kind, new Date())
          : undefined);
      const examples =
        p.learnEdits && r.kind !== "trend"
          ? (await db.examples(brandId, avatarId, memory?.since, r.kind)).map(
              (x) => ({
                hook: x.copy.lines[0],
                caption: x.copy.caption,
              }),
            )
          : [];
      const profileDNA =
        dna && (r.kind === "reel" || r.kind === "carousel")
          ? fingerprint(dna, r.kind, edits)
          : null;
      const topic =
        dna?.audience &&
        selected &&
        !selected.expired &&
        !selected.manual &&
        r.platform === "Instagram"
          ? commonQuestion(
              await inbox(s.userId, id, selected.id)
                .questionCounts()
                .catch((e) => {
                  reportFailure("director.questions", e);
                  return undefined;
                }),
            )?.name
          : undefined;
      const evidence =
        dna?.outcomes && sample && (r.kind === "reel" || r.kind === "carousel")
          ? performanceEvidence(
              sample,
              memory?.goal ?? "Engagement",
              new Date(),
              r.kind,
              r.platform,
            ).recommendation
          : undefined;
      const signal =
        evidence &&
        !profileDNA?.spans.find((v) => v.feature === evidence.id)?.pin
          ? evidence?.advice
          : undefined;
      const creativeDNA = profileDNA
        ? guidanceFor(profileDNA, topic, signal)
        : undefined;
      const base = {
        dnaRevision: creativeDNA ? training?.revision : undefined,
        director: r.director ?? (r.rewrite ? source?.data.director : undefined),
        story: (r.kind === "carousel" && r.story) || undefined,
        focus: r.focus,
        reference: r.reference ?? source?.data.reference,
        brandId,
        avatarId:
          avatarId === null &&
          r.avatarId === undefined &&
          source?.data.avatarId !== null
            ? undefined
            : avatarId,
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
          fonts: design.fonts,
          palette: design.palette,
          alignment: "left",
          size: 86,
        }),
      };
      const openingTechniques = r.opening
        ? undefined
        : await learnedOpenings(
            {
              learnEdits: p.learnEdits,
              memory,
              kind: r.kind,
              avatar: avatarId,
              rewriting: !!r.rewrite,
            },
            async () => edits,
          );
      const pastHooks =
        writing && isPost && p.learnEdits && !r.rewrite && !r.opening
          ? (await db.list(r.kind, 30, brandId))
              .filter(
                (x) =>
                  x.data.brandId === brandId &&
                  (x.data.avatarId ?? null) === (avatarId ?? null) &&
                  (!memory?.since || +x.createdAt >= Date.parse(memory.since)),
              )
              .map((x) => x.data.lines[0])
          : [];
      const draft = r.ai
        ? await generate(
            { ...r, focus },
            base,
            {
              creativeDNA,
              creativeBrief: isPost
                ? creativeBrief(
                    r.topic,
                    r.kind === "reel" ? "Reel" : r.story ? "Story" : "Carousel",
                    r.intent,
                    customer?.answers ?? fromBrand(p),
                    offer?.name,
                  )
                : undefined,
              learnedRhythm:
                memory?.useAI &&
                memory.adaptCopy &&
                p.learnEdits &&
                isPost &&
                !avatarId
                  ? editSignature(edits, r.kind).filter(
                      (t) => !memory.muted?.includes(t.id),
                    )
                  : undefined,
              creatorRatings: preferences.length ? preferences : undefined,
              researchRound: priorResearch.length,
              postIdea:
                r.starterId === "follow-up"
                  ? "Develop the supplied past title into a practical follow-up checklist. Introduce fresh examples."
                  : undefined,
              brandNotes: guidance(memory),
              approvedSources: sources?.length ? sources : undefined,
              copyHabits:
                memory?.adaptCopy && edits.length
                  ? writingGuidance(edits, r.kind, memory.muted)
                  : undefined,
              openingTechniques,
              experiment: compatibleExperiment(
                sample && !avatarId && !r.focus
                  ? writingTest(
                      sample,
                      r.platform,
                      r.kind,
                      memory?.goal ?? "Engagement",
                      new Date(),
                    )
                  : undefined,
                r.kind,
                openingTechniques,
                memory?.ignoredOpenings,
              ),
              preferences:
                r.kind === "trend"
                  ? undefined
                  : await creatorFeedback(s.userId, id).preferences(),
              followUp: focus ? experiments[focus] : undefined,
              edit: r.rewrite?.prompt,
              format: r.formatId
                ? radarExample(r.formatId, p.pillars)
                : undefined,
              brand,
              customer: customer
                ? customerGuidance(customer.answers)
                : undefined,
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
            },
            fetch,
            {
              memory:
                creativeDNA && profileDNA && dna
                  ? {
                      profile: profileDNA,
                      references: dna.references
                        .filter((v) => v.kind === r.kind)
                        .map((v) => v.body),
                    }
                  : undefined,
              rules: policy.rules,
              pastHooks,
              record(result) {
                audit = {
                  ...result,
                  brand: brandId,
                  revision: policy.revision,
                };
              },
            },
          )
        : {
            ...base,
            ...localDraft(
              r,
              p,
              offer?.name,
              examples[0]?.hook,
              source?.data,
              customer?.answers,
            ),
          };
      const value = draftSchema.parse(keepOpening(draft, r.opening));
      if (!r.ai && (r.kind === "carousel" || r.kind === "reel")) {
        value.variants = draftHooks(value.lines[0], [
          ...(source?.data.variants ?? []),
          ...value.variants,
        ]);
      }
      if (
        priorResearch.some(
          ({ data }) =>
            data.caption.trim() === value.caption.trim() ||
            data.lines.join("\n") === value.lines.join("\n"),
        )
      ) {
        await db.finish(r.key);
        return {
          error:
            "This search repeated a recent result. No credits used. Try a different focus.",
        };
      }
      const issue = check(value);
      if (issue) {
        await db.finish(r.key);
        return { error: issue + " Check your topic and profile examples." };
      }
      const result = await db.finish(r.key, value, audit);
      if (!result) return { error: "Request expired. Try again." };
      console.info(
        JSON.stringify({
          event: "draft.created",
          kind: r.kind,
          source: base.source,
        }),
      );
      revalidatePath("/overview");
      if (r.director) revalidatePath("/director");
      return { result };
    } catch (error) {
      reportFailure("draft.create", error);
      try {
        await db.finish(
          r.key,
          undefined,
          error instanceof QualityBlock && audit
            ? {
                ...audit,
                result: "blocked",
                reason: audit.result === "blocked" ? audit.reason : "rules",
              }
            : undefined,
        );
      } catch (recovery) {
        reportFailure("draft.recovery", recovery);
        return {
          pending: true,
          error:
            "We couldn’t confirm the draft or credit balance. Check the original request before starting another.",
        };
      }
      if (error instanceof OutlineTooLong)
        return {
          error:
            "This outline needs more space. Choose a longer carousel, shorten the source or use Claude to condense it.",
        };
      // A committed save can outlive a dropped database response or a cache
      // invalidation error. Report the recorded outcome before promising a refund.
      const recorded = await db
        .generationStatus(r.key, r.kind)
        .catch((failure: unknown) => {
          reportFailure("draft.recovery", failure);
          return { state: "unknown" as const };
        });
      if (recorded.state === "done") return { result: recorded.result };
      if (recorded.state !== "failed")
        return {
          pending: true,
          error: "Check the draft status before trying again.",
        };

      if (error instanceof QualityBlock)
        return {
          error:
            "Quality check stopped this draft. " +
            error.message.replace(/^Invalid generated copy\. /, "") +
            (r.ai
              ? " Credits refunded."
              : " Change the topic or use a different template."),
        };
      return {
        error: r.ai
          ? "Generation failed. Credits were refunded. Try again or choose a template."
          : "Check your prompt length and profile, then retry.",
      };
    }
  });
}
export async function saveDraft(
  id: string,
  key: string,
  version: number,
  input: unknown,
  scheduledFor: Date | null,
  autosave = false,
) {
  return track("action.create.saveDraft", async () => {
    const s = await context(id);
    const result = await content(s.userId, id).edit(
      z.uuid().parse(key),
      version,
      input,
      z.date().nullable().parse(scheduledFor),
      autosave,
    );
    revalidatePath("/overview");
    return result;
  });
}
export async function clearExamples(id: string) {
  return track("action.create.clearExamples", async () => {
    const s = await context(id);
    if (s.role === "member") throw Error("Owner or admin required");
    await content(s.userId, id).reset();
    revalidatePath("/settings/design");
  });
}

export async function customerOptions(workspace: string) {
  return track("action.create.customerOptions", async () => {
    const s = await context(workspace);
    return choices(await customerProfiles(s.userId, s.id).list());
  });
}
export async function launchOptions(workspace: string, account?: string) {
  return track("action.create.launchOptions", async () => {
    const s = await context(workspace);
    if ((await currentAccount()).active?.id !== account)
      throw Error("Account changed");
    const [ideas, offers, { design }, people, reader] = await Promise.all([
      content(s.userId, s.id).list("idea", 40, account),
      s.offers(),
      kitFor(s.id, account),
      customerProfiles(s.userId, s.id).list(),
      s.profile(),
    ]);
    return {
      ideas: ideas.map(({ id, title, data }) => ({
        id,
        title,
        intent: data.intent,
        platform: data.platform,
        offerId: data.offerId,
        avatarId: data.avatarId,
      })),
      defaultReader: fromBrand(reader),
      readers: people
        .filter((p) => !p.archived)
        .map(({ id, answers }) => ({ id, answers })),
      customers: choices(people),
      offers: offers.map(({ id, name, avatarId }) => ({ id, name, avatarId })),
      design: design.name,
    };
  });
}

export async function writeVariation(
  id: string,
  key: string,
  account: string | undefined,
  sourceId: string,
  version: number,
  prompt: string,
) {
  return track("action.create.writeVariation", async () => {
    const s = await context(id),
      db = content(s.userId, id);
    const item = await db.item(z.uuid().parse(sourceId));
    if (
      !item ||
      item.version !== version ||
      item.data.brandId !== account ||
      (await currentAccount()).active?.id !== account
    )
      return {
        error:
          "Choose the original account and reload the latest saved version.",
      } as const;
    const d = item.data;
    const response = await createDraft(id, {
      key,
      account,
      sourceId,
      kind: item.kind,
      topic: d.topic,
      story: d.story,
      intent: d.intent,
      platform: d.platform,
      offerId: d.offerId,
      mode: d.mode,
      count: d.kind === "carousel" ? d.lines.length : 7,
      ai: true,
      rewrite: { prompt, version },
    });
    if ("error" in response) return response;
    const next = await db.item(response.result);
    if (
      !next ||
      next.data.parentId !== sourceId ||
      next.data.brandId !== account
    )
      return {
        error: "The variation is unavailable. Check My content.",
      } as const;
    return { lines: next.data.lines, caption: next.data.caption };
  });
}
