import { limits } from "./tier";
import { noteUrl } from "../voice-note";
import { matchOffer } from "../reply-rules";
import { reportFailure } from "../failures";
import { and, desc, eq, sql, inArray, exists, ne } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  rules,
  offers,
  leads,
  messages,
  instagram,
  subscribers,
} from "./schema";
import { scopedDb } from "./scoped";
import {
  acknowledgement,
  acknowledgeComment,
  defaults,
  policy,
  replyPlan,
  deliver,
  stages,
} from "../agent";
import { config, openToken } from "../instagram";
import { isStop } from "../inbound";
import { lint } from "../ai/lint";
export const live = () =>
  !!(
    config() &&
    process.env.INSTAGRAM_SEND === "true" &&
    process.env.INSTAGRAM_INBOX === "true"
  );
const change = z.object({
  stage: z.enum(stages),
  product: z.union([z.uuid(), z.literal("")]),
  paused: z.boolean(),
  note: z.string().trim().max(1000),
});
const sample = z.object({
  handle: z.string().trim().min(1).max(64),
  channel: z.enum(["Comment", "DM"]),
  body: z.string().trim().min(1).max(2000),
});
export function inbox(user: string, id: string, connection?: string) {
  const { run } = scopedDb(user, id);
  const scope = and(
      eq(leads.workspaceId, id),
      connection ? eq(leads.connection, connection) : undefined,
    ),
    byId = (key: string) => and(scope, eq(leads.id, key));
  const owned = eq(rules.workspaceId, id);
  const uncertain = sql`(${messages.state}='unknown' or (${messages.state}='sending' and ${messages.sent}<now()-interval '2 minutes'))`;
  const pending = (key: string) =>
    and(
      eq(messages.workspaceId, id),
      eq(messages.lead, key),
      inArray(messages.state, ["sending", "unknown"]),
    );
  return {
    questionCounts: (expanded = false) =>
      run(async (tx, role) => {
        if (role === "member" || !connection || connection === "practice")
          return;
        // Count each conversation once per theme. Text never leaves PostgreSQL.
        const count = (pattern: string, comments = false) =>
          sql<number>`count(distinct ${messages.lead}) filter(where ${messages.body} ~* ${pattern} ${comments ? sql`and ${messages.channel}='Comment'` : sql``})::int`;
        const [row] = await tx
          .select({
            ...(expanded
              ? {
                  failed: count(
                    "(already tried|didn.t work|tried everything|still stuck|nothing works)",
                  ),
                  trust: count(
                    "\\m(reviews?|testimonials?|scam|refund|guarantee|proof)\\M",
                  ),
                  help: count(
                    "(where do i start|how do i|can you show|step by step|how can i)",
                  ),
                  positiveComments: count(
                    "\\m(helpful|love|thanks|thank you|needed this)\\M",
                    true,
                  ),
                  confusedComments: count(
                    "\\m(confused|unclear|don.t understand|what do you mean)\\M",
                    true,
                  ),
                }
              : {}),
            price: count(
              String.raw`\m(price|pricing|costs?|budget|afford|expensive|payment|how much)\M`,
            ),
            timing: count(
              String.raw`\m(how long|timeline|start date|when can|availability|how soon)\M`,
            ),
            fit: count(
              String.raw`\m(beginner|new to|right for me|good fit|experience required|eligible|requirements?)\M`,
            ),
          })
          .from(messages)
          .innerJoin(
            leads,
            and(
              eq(messages.workspaceId, leads.workspaceId),
              eq(messages.lead, leads.id),
            ),
          )
          .where(
            and(
              scope,
              eq(messages.state, "inbound"),
              inArray(messages.channel, ["DM", "Comment"]),
              eq(leads.blocked, false),
              sql`${messages.sent} between now()-interval '30 days' and now()`,
            ),
          );
        return row;
      }),
    deliveryActivity: () =>
      run(async (tx, role) => {
        if (role === "member") return [];
        const recent = sql`${messages.sent} >= now()-interval '7 days'`;
        const confirmed = sql`${recent} and ${messages.state} in ('sent','verified')`;
        return tx
          .select({
            connection: leads.connection,
            inbound: sql<number>`count(*) filter(where ${recent} and ${messages.state}='inbound')::int`,
            confirmed: sql<number>`count(*) filter(where ${confirmed})::int`,
            audio: sql<number>`count(*) filter(where ${confirmed} and ${messages.automated} and ${messages.channel}='DM' and ${messages.body}='[Voice note]')::int`,
            review: sql<number>`count(*) filter(where ${uncertain})::int`,
          })
          .from(messages)
          .innerJoin(
            leads,
            and(
              eq(messages.workspaceId, leads.workspaceId),
              eq(messages.lead, leads.id),
            ),
          )
          .where(
            and(
              scope,
              ne(leads.connection, "practice"),
              sql`(${recent} or ${uncertain})`,
            ),
          )
          .groupBy(leads.connection);
      }),
    reviews: () =>
      run(async (tx, role) => {
        if (role === "member") return [];
        return tx
          .select({
            id: messages.id,
            lead: leads.id,
            handle: leads.handle,
            connection: leads.connection,
            channel: messages.channel,
            sent: messages.sent,
          })
          .from(messages)
          .innerJoin(
            leads,
            and(
              eq(messages.workspaceId, leads.workspaceId),
              eq(messages.lead, leads.id),
            ),
          )
          .where(and(scope, uncertain, ne(leads.connection, "practice")))
          .orderBy(messages.sent, messages.id)
          .limit(11);
      }),
    review: (key: string, message: string, result: string) =>
      run(async (tx, role) => {
        if (
          role === "member" ||
          !z.uuid().safeParse(message).success ||
          !["verified", "unconfirmed"].includes(result)
        )
          return false;
        const [lead] = await tx
          .select({ id: leads.id })
          .from(leads)
          .where(and(byId(key), ne(leads.connection, "practice")))
          .for("update");
        if (!lead) return false;
        const [row] = await tx
          .update(messages)
          .set({ state: result })
          .where(
            and(
              eq(messages.workspaceId, id),
              eq(messages.id, message),
              eq(messages.lead, key),
              uncertain,
            ),
          )
          .returning({ sent: messages.sent, channel: messages.channel });
        if (!row) return false;
        await tx.insert(messages).values({
          workspaceId: id,
          lead: key,
          event: "review:" + message,
          remote: "",
          channel: "Internal",
          actor: user,
          sent: new Date(),
          state: "note",
          body:
            row.channel +
            " at " +
            row.sent.toISOString() +
            " · " +
            (result === "verified"
              ? "Seen in Instagram"
              : "Could not confirm in Instagram") +
            ". No resend.",
        });
        await tx
          .update(leads)
          .set({
            revision: sql`${leads.revision}+1`,
            ...(result === "unconfirmed" ? { paused: true } : {}),
          })
          .where(byId(key));
        return true;
      }),
    policy: () =>
      run(
        async (tx) =>
          (await tx.select().from(rules).where(owned))[0] ?? {
            ...defaults,
            revision: 0,
          },
      ),
    configure: (input: unknown, revision: number) =>
      run(async (tx, role) => {
        if (role === "member") return false;
        const data = policy.safeParse(input);
        if (!data.success) return false;
        const row = revision
          ? await tx
              .update(rules)
              .set({ ...data.data, revision: revision + 1 })
              .where(and(owned, eq(rules.revision, revision)))
              .returning()
          : await tx
              .insert(rules)
              .values({ ...data.data, workspaceId: id })
              .onConflictDoNothing()
              .returning();
        return !!row.length;
      }),
    list: (
      stage?: string,
      q = "",
      offset = 0,
      limit = 100,
      channel?: "DM" | "Comment",
    ) =>
      run((tx) =>
        tx
          .select()
          .from(leads)
          .where(
            and(
              scope,
              stage ? eq(leads.stage, stage) : undefined,
              channel
                ? and(
                    ne(leads.connection, "practice"),
                    exists(
                      tx
                        .select({ id: messages.id })
                        .from(messages)
                        .where(
                          and(
                            eq(messages.workspaceId, id),
                            eq(messages.lead, leads.id),
                            eq(messages.state, "inbound"),
                            eq(messages.channel, channel),
                          ),
                        ),
                    ),
                  )
                : undefined,
              q ? sql`strpos(lower(${leads.handle}),lower(${q}))>0` : undefined,
            ),
          )
          .orderBy(desc(leads.lastInbound), desc(leads.id))
          .offset(offset)
          .limit(limit),
      ),
    detail: (key: string) =>
      run(async (tx) => {
        const [lead] = await tx.select().from(leads).where(byId(key));
        if (!lead) return;
        const thread = await tx
          .select()
          .from(messages)
          .where(and(eq(messages.workspaceId, id), eq(messages.lead, key)))
          .orderBy(desc(messages.sent), desc(messages.createdAt))
          .limit(100);
        const [incoming] = await tx
          .select()
          .from(messages)
          .where(
            and(
              eq(messages.workspaceId, id),
              eq(messages.lead, key),
              eq(messages.state, "inbound"),
            ),
          )
          .orderBy(desc(messages.sent), desc(messages.createdAt))
          .limit(1);
        const [attempt] = incoming
          ? await tx
              .select({ state: messages.state })
              .from(messages)
              .where(
                and(
                  eq(messages.workspaceId, id),
                  eq(messages.event, "out:" + incoming.id),
                ),
              )
          : [];
        return {
          lead,
          thread,
          pending: !!(
            await tx
              .select({ id: messages.id })
              .from(messages)
              .where(pending(key))
              .limit(1)
          )[0],
          reviews: await tx
            .select({
              id: messages.id,
              channel: messages.channel,
              sent: messages.sent,
              body: messages.body,
            })
            .from(messages)
            .where(and(pending(key), uncertain))
            .orderBy(messages.sent)
            .limit(10),
          incoming:
            incoming && incoming.sent >= lead.lastInbound
              ? incoming
              : undefined,
          attempt,
        };
      }),
    practice: (input: unknown) =>
      run(async (tx, role) => {
        const v = sample.safeParse(input);
        if (role === "member" || !v.success) return;
        const { handle, body, channel } = v.data,
          now = new Date(),
          blocked = isStop(body);
        const [lead] = await tx
          .insert(leads)
          .values({
            workspaceId: id,
            connection: "practice",
            handle,
            sender: randomUUID(),
            lastInbound: now,
            blocked,
            paused: blocked,
            stage: blocked ? "Closed" : "New",
          })
          .returning();
        await tx.insert(messages).values({
          workspaceId: id,
          lead: lead.id,
          body,
          channel,
          sent: now,
          event: randomUUID(),
          remote: "",
          state: "inbound",
        });
        return lead.id;
      }),
    update: (key: string, revision: number, input: unknown) =>
      run(async (tx, role) => {
        const v = change.safeParse(input);
        if (role === "member" || !v.success) return false;
        const { stage, product, paused, note } = v.data;
        if (
          product &&
          !(
            await tx
              .select({ id: offers.id })
              .from(offers)
              .where(
                and(
                  eq(offers.workspaceId, id),
                  eq(offers.id, product),
                  eq(offers.archived, false),
                ),
              )
          ).length
        )
          return false;
        const [row] = await tx
          .update(leads)
          .set({
            product: product || null,
            stage,
            paused,
            revision: revision + 1,
          })
          .where(
            and(
              byId(key),
              eq(leads.revision, revision),
              eq(leads.blocked, false),
            ),
          )
          .returning();
        if (!row) return false;
        await tx.insert(messages).values({
          workspaceId: id,
          lead: key,
          event: randomUUID(),
          remote: "",
          channel: "Internal",
          body: [stage, paused ? "Paused" : "", note]
            .filter(Boolean)
            .join(" · "),
          sent: new Date(),
          state: "note",
          actor: user,
        });
        return true;
      }),
    remove: (key: string, revision: number) =>
      run(async (tx, role) => {
        if (role === "member") return false;
        return !!(
          await tx
            .delete(leads)
            .where(
              and(
                byId(key),
                eq(leads.revision, revision),
                eq(leads.connection, "practice"),
              ),
            )
            .returning()
        ).length;
      }),
    reply: async (
      key: string,
      revision: number,
      expected: string,
      ruleVersion: number,
      offerVersion: string,
      text: string,
      automated = false,
      send: typeof fetch = fetch,
      publicReply = false,
      noteId?: string,
    ) => {
      const body = noteId
        ? "[Voice note]"
        : publicReply
          ? acknowledgement
          : text.trim();
      if (!body || body.length > 900 || lint(body)) return "invalid";
      const c = config();
      const job = await run(async (tx, role) => {
        if (role === "member") return;
        const [rule] = await tx.select().from(rules).where(owned).for("share");
        if (
          !rule ||
          rule.revision !== ruleVersion ||
          (automated &&
            (!rule.automatic ||
              process.env.INSTAGRAM_AUTOMATIC !== "true" ||
              !(await limits(tx, id)).automatic))
        )
          return;
        const [lead] = await tx
          .select()
          .from(leads)
          .where(and(byId(key), eq(leads.revision, revision)))
          .for("update");
        if (!lead) return;
        if (
          (
            await tx
              .select({ id: messages.id })
              .from(messages)
              .where(pending(key))
              .limit(1)
          ).length
        )
          return;
        const [incoming] = await tx
          .select()
          .from(messages)
          .where(
            and(
              eq(messages.workspaceId, id),
              eq(messages.lead, key),
              eq(messages.state, "inbound"),
            ),
          )
          .orderBy(desc(messages.sent), desc(messages.createdAt))
          .limit(1);
        if (
          !incoming ||
          incoming.sent < lead.lastInbound ||
          incoming.id !== expected
        )
          return;
        const products = await tx
          .select()
          .from(offers)
          .where(and(eq(offers.workspaceId, id), eq(offers.archived, false)))
          .for("share");
        const plan = replyPlan(incoming, lead, products, rule);
        if (
          plan.reason ||
          !plan.offer ||
          plan.offer.id + ":" + plan.offer.updatedAt.toISOString() !==
            offerVersion
        )
          return;
        if (noteId && (!automated || publicReply || plan.comment)) return;
        if (automated && !plan.comment) {
          const matches = matchOffer(incoming.body, products);
          const note =
            matches.length === 1
              ? (
                  await tx.execute<{ id: string }>(
                    sql`select id from keyword_voice_notes where workspace_id=${id} and offer=${plan.offer.id} and keyword=${plan.offer.keyword}`,
                  )
                ).rows[0]
              : undefined;
          if (note?.id !== noteId) return;
        }
        if (publicReply) {
          if (
            !automated ||
            !plan.comment ||
            !rule.acknowledge ||
            process.env.INSTAGRAM_PUBLIC_REPLIES !== "true"
          )
            return;
          const [confirmed] = await tx
            .select({ id: messages.id })
            .from(messages)
            .where(
              and(
                eq(messages.workspaceId, id),
                eq(messages.lead, key),
                eq(messages.event, "out:" + incoming.id),
                eq(messages.automated, true),
                eq(messages.state, "sent"),
              ),
            );
          if (!confirmed) return;
        }
        const practice = lead.connection === "practice";
        if (!practice && (!live() || !c)) return;
        const [account] = practice
          ? []
          : await tx
              .select()
              .from(instagram)
              .where(
                and(
                  eq(instagram.workspaceId, id),
                  eq(instagram.id, lead.connection),
                ),
              );
        if (!practice && (!account || account.expires <= new Date())) return;
        if (account) {
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${account.id},0))`,
          );
          const [recent] = await tx
            .select({
              minute: sql<number>`count(*) filter(where ${messages.sent}>now()-interval '1 minute')::int`,
              hour: sql<number>`count(*)::int`,
            })
            .from(messages)
            .innerJoin(leads, eq(leads.id, messages.lead))
            .where(
              and(
                scope,
                eq(leads.connection, lead.connection),
                inArray(messages.state, [
                  "sending",
                  "sent",
                  "unknown",
                  "verified",
                  "unconfirmed",
                ]),
                sql`${messages.sent}>now()-interval '1 hour'`,
              ),
            );
          if (recent.minute >= 10 || recent.hour >= 180) return;
        }
        const [out] = await tx
          .insert(messages)
          .values({
            workspaceId: id,
            lead: key,
            event: (publicReply ? "public:" : "out:") + incoming.id,
            automated,
            channel: publicReply
              ? "Public reply"
              : plan.comment
                ? "Private reply"
                : "DM",
            state: practice ? "simulated" : "sending",
            body,
            remote: "",
            sent: new Date(),
            actor: user,
          })
          .onConflictDoNothing()
          .returning();
        if (!out) return;
        const limit = lead.turns + 1 >= rule.cap;
        await tx
          .update(leads)
          .set({
            turns: lead.turns + 1,
            revision: revision + 1,
            product: plan.offer.id,
            ...(limit ? { stage: "Handoff", paused: true } : {}),
          })
          .where(byId(key));
        return {
          out,
          offer: plan.offer.id,
          account,
          recipient: plan.comment
            ? { comment_id: incoming.remote }
            : { id: lead.sender },
        };
      });
      if (!job) return "stale";
      if (!job.account || !c) return "simulated";
      let remote = "";
      try {
        const a = job.account;
        remote =
          publicReply && job.recipient.comment_id
            ? await acknowledgeComment(
                c.version,
                job.recipient.comment_id,
                openToken(a.sealed, c.key, id + ":" + a.account),
                send,
              )
            : await deliver(
                c.version,
                a.account,
                openToken(a.sealed, c.key, id + ":" + a.account),
                job.recipient,
                noteId
                  ? { audioUrl: noteUrl(user, id, noteId, job.offer) }
                  : body,
                send,
              );
      } catch (failure) {
        reportFailure("inbox.delivery", failure);
        /* An uncertain provider result must never be retried automatically. */
      }
      const state = remote ? "sent" : "unknown";
      await run(async (tx) => {
        await tx
          .update(messages)
          .set({ remote, state })
          .where(
            and(
              eq(messages.workspaceId, id),
              eq(messages.id, job.out.id),
              eq(messages.state, "sending"),
            ),
          );
      });
      return state;
    },
  };
}
export function audience(user: string, id: string) {
  const { run } = scopedDb(user, id);
  const owned = eq(subscribers.workspaceId, id);
  return {
    list: (q: string, offset = 0, limit = 100, label = "") =>
      run((tx) =>
        tx
          .select()
          .from(subscribers)
          .where(
            and(
              owned,
              label ? sql`${label}=any(${subscribers.labels})` : undefined,
              sql`strpos(lower(${subscribers.email}),${q.trim().toLowerCase().slice(0, 254)})>0`,
            ),
          )
          .orderBy(desc(subscribers.createdAt), desc(subscribers.id))
          .offset(offset)
          .limit(limit),
      ),
    add: (data: unknown) =>
      run(async (tx, role) => {
        const parsed = z
          .object({
            email: z.email().max(254).toLowerCase(),
            name: z.string().trim().max(100),
            source: z.string().trim().min(3).max(150),
            consent: z.literal("on"),
          })
          .safeParse(data);
        if (!parsed.success || role === "member") return false;
        return !!(
          await tx
            .insert(subscribers)
            .values({
              ...parsed.data,
              workspaceId: id,
              status: "Subscribed",
              consent: new Date(),
            })
            .onConflictDoNothing()
            .returning()
        ).length;
      }),
    unsubscribe: (key: string) =>
      run(async (tx, role) => {
        if (role === "member") return;
        await tx
          .update(subscribers)
          .set({ status: "Unsubscribed" })
          .where(and(owned, eq(subscribers.id, key)));
      }),
  };
}
