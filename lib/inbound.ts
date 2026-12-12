import { createHmac, timingSafeEqual, createHash } from "node:crypto";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { db } from "./db/scoped";
export function signed(body: Buffer, signature: string, key: string) {
  if (!key || !/^sha256=[0-9a-f]{64}$/.test(signature)) return false;
  return timingSafeEqual(
    createHmac("sha256", key).update(body).digest(),
    Buffer.from(signature.slice(7), "hex"),
  );
}
const entity = z.string().regex(/^\d{1,40}$/);
const eventId = z.string().min(1).max(512);
const text = z.string().trim().min(1).max(4000);
const person = z.object({
  id: entity,
  username: z.string().max(80).optional(),
});
const dm = z.object({
  sender: person,
  recipient: person,
  timestamp: z.number().positive(),
  message: z.object({
    mid: eventId,
    text,
    is_echo: z.boolean().optional(),
    is_deleted: z.boolean().optional(),
  }),
});
const comment = z.object({
  field: z.literal("comments"),
  value: z.object({ id: entity, from: person, text }),
});
const payload = z.object({
  object: z.literal("instagram"),
  entry: z
    .array(
      z.object({
        id: entity,
        time: z.number().optional(),
        messaging: z.array(z.unknown()).default([]),
        changes: z.array(z.unknown()).default([]),
      }),
    )
    .max(100),
});
export function isStop(s: string) {
  return /\b(stop|unsubscribe|opt\s*out|leave me alone|remove me|do not (?:contact|message)|don['’]t (?:contact|message))\b/i.test(
    s,
  );
}
export function parseEvents(raw: unknown) {
  const data = payload.parse(raw);
  const events = [];
  for (const entry of data.entry) {
    for (const row of entry.messaging) {
      const p = dm.safeParse(row);
      if (!p.success) continue;
      const { message, sender, recipient, timestamp } = p.data;
      if (
        message.is_echo ||
        message.is_deleted ||
        sender.id === entry.id ||
        recipient.id !== entry.id
      )
        continue;
      events.push({
        account: entry.id,
        channel: "DM",
        sender,
        text: message.text,
        remote: message.mid,
        timestamp,
      });
    }
    for (const row of entry.changes) {
      const p = comment.safeParse(row);
      if (!p.success || !entry.time || p.data.value.from.id === entry.id)
        continue;
      const { from, text, id } = p.data.value;
      events.push({
        account: entry.id,
        channel: "Comment",
        sender: from,
        text,
        remote: id,
        timestamp: entry.time,
      });
    }
  }
  if (events.length > 100) throw Error("Too many events");
  return events
    .map((e) => ({
      ...e,
      received: new Date(e.timestamp < 1e11 ? e.timestamp * 1000 : e.timestamp),
      key: createHash("sha256")
        .update(JSON.stringify([e.account, e.channel, e.remote]))
        .digest("hex"),
    }))
    .filter((e) => Number.isFinite(e.received.valueOf()))
    .sort((a, b) => a.key.localeCompare(b.key));
}
export async function ingest(events: ReturnType<typeof parseEvents>) {
  if (!events.length) return;
  // Lock in a consistent order across concurrent batches and commit once.
  const rows = events.map(
    (e) =>
      sql`(${e.account}::text,${e.sender.id}::text,${e.sender.username || e.sender.id}::text,${e.key}::text,${e.channel}::text,${e.text}::text,${e.remote}::text,${e.received.toISOString()}::timestamptz,${isStop(e.text)}::boolean)`,
  );
  await db.execute(sql`select append_inbound(a,s,h,k,c,b,r,t,stop_requested) from
  (select * from (values ${sql.join(rows, sql`, `)}) as batch(a,s,h,k,c,b,r,t,stop_requested) order by a,s,k) as ordered_events`);
}
