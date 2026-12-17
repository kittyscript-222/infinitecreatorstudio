import { senderFor } from "./senders";
import { journey, options, personalize, renderLetter } from "./letters";
import { eligible } from "./segments";
import { mailWebhookReady } from "../mail-events";
import { reportFailure } from "../failures";
import { checkKitConsent } from "./kit";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { db, scopedDb } from "../db/scoped";
import { resolve } from "./store";
export function deliveryReady() {
  return !!(
    process.env.COMMERCE_EMAIL === "true" &&
    process.env.EMAIL_DOMAIN_VERIFIED === "true" &&
    process.env.EMAIL_FROM &&
    process.env.RESEND_API_KEY &&
    process.env.APP_URL?.startsWith("https://") &&
    (process.env.DELIVERY_SECRET?.length ?? 0) >= 32
  );
}
export function emailSetup(workspace = "") {
  const sender = senderFor(workspace);
  return [
    { label: "Verified delivery service", ok: deliveryReady() },
    { label: "Sender configuration", ok: !!sender?.from },
    { label: "Mailing address", ok: !!sender?.address },
    { label: "Bounce and complaint signing key", ok: mailWebhookReady() },
    {
      label: "Marketing enabled",
      ok: process.env.CAMPAIGNS_ENABLED === "true",
    },
  ];
}
export const campaignReady = (workspace = "") =>
  emailSetup(workspace).every((item) => item.ok);
export function signupReady(id: string, welcome: string[], settings: unknown) {
  if (!deliveryReady() || !senderFor(id)) return false;
  const flow = journey.parse(settings);
  return (
    campaignReady(id) ||
    !(
      welcome.some(Boolean) ||
      flow.gift ||
      flow.branches.some((b) => b.message)
    )
  );
}
export function proof(action: string, id: string, target: string) {
  const secret = process.env.DELIVERY_SECRET;
  if (!secret || secret.length < 32) throw Error("Missing delivery secret");
  return createHmac("sha256", secret)
    .update([action, id, target].join(":"))
    .digest("base64url");
}
export async function signup(handle: string, input: unknown) {
  const email = z.email().max(254).toLowerCase().safeParse(input);
  if (!email.success) return;
  const s = await resolve("public", handle);
  if (!s) return;
  await s.run(async (tx) => {
    const w = s.id;
    const [shop] = (
      await tx.execute<{ welcome: string[]; journey: unknown }>(
        sql`select welcome,journey from shops where workspace_id=${w} and handle=${handle} and published and optin for share`,
      )
    ).rows;
    if (!shop || !signupReady(w, shop.welcome, shop.journey)) return;
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${w},42))`,
    );
    const [r] = (
      await tx.execute<{
        id: string;
      }>(sql`insert into signups(workspace_id,email)
 select ${w}::uuid,${email.data} where exists(select from shops where workspace_id=${w} and optin and published and handle=${handle})
 and (select count(*) from signups where workspace_id=${w} and created_at>now()-interval '1 hour')<100
 and not exists(select from subscribers where workspace_id=${w} and email=${email.data})
 on conflict(workspace_id,email) do update set created_at=now(),id=gen_random_uuid() where signups.created_at<now()-interval '24 hours' returning id`)
    ).rows;
    if (r)
      await tx.execute(
        sql`insert into mail_jobs(workspace_id,kind,target,email) values(${w},'confirm',${r.id},${email.data})`,
      );
  });
}
export async function respond(
  action: string,
  id: string,
  target: string,
  code: string,
) {
  if (
    !["confirm", "unsubscribe"].includes(action) ||
    !z.uuid().safeParse(id).success ||
    !z.uuid().safeParse(target).success ||
    !/^[-\w]{43}$/.test(code) ||
    !timingSafeEqual(Buffer.from(code), Buffer.from(proof(action, id, target)))
  )
    return false;
  const s = await resolve("internal", id);
  if (!s) return false;
  return s.run(async (tx) => {
    if (action === "unsubscribe")
      return (
        (
          await tx.execute(
            sql`update subscribers set status='Unsubscribed',updated_at=now() where id=${target} and workspace_id=${id}`,
          )
        ).rowCount === 1
      );
    const [person] = (
      await tx.execute<{
        id: string;
        email: string;
      }>(sql`insert into subscribers(workspace_id,email,name,status,source,consent,labels)
 select g.workspace_id,g.email,'','Subscribed','Storefront double opt-in',now(),array_remove(array[nullif(p.journey->>'signupTag','')],null) from signups g join shops p using(workspace_id) where g.workspace_id=${id} and g.id=${target} and p.published and p.optin and g.created_at>now()-interval '24 hours'
 on conflict do nothing returning id,email`)
    ).rows;
    if (!person) return false;
    if (!campaignReady(id)) return true;
    const [shop] = (
      await tx.execute<{ journey: unknown }>(
        sql`select journey from shops where workspace_id=${id}`,
      )
    ).rows;
    for (const [index, day] of journey.parse(shop.journey).days.entries())
      await tx.execute(
        sql`insert into mail_jobs(workspace_id,email,kind,target,due) values(${id},${person.email},${"welcome" + [0, 2, 5][index]},${person.id},now()+${day}*interval '1 day')`,
      );
    return true;
  });
}
const maxAttempts = 4;
type Job = { workspace: string; actor: string; job: string };
export async function dueMail() {
  return (await db.execute<Job>(sql`select * from mail_due_work()`)).rows;
}
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("\n", "<br>");
export async function dispatch(
  { workspace: id, actor, job }: Job,
  send: typeof fetch = fetch,
) {
  if (!deliveryReady()) return;
  const { run } = scopedDb(actor, id);
  const payload = await run(async (tx) => {
    const [m] = (
      await tx.execute<{
        kind: string;
        campaign: string | null;
        variant: string;
        handle: string;
        journey: unknown;
        email: string;
        target: string;
        name: string;
        welcome: string[];
        attempts: number;
        optin: boolean;
        published: boolean;
      }>(
        sql`select m.campaign,m.variant,s.handle,s.journey,m.kind,m.email,m.target,m.attempts,s.name,s.welcome,s.optin,s.published from mail_jobs m join shops s using(workspace_id) where m.id=${job} and m.workspace_id=${id} and state='queued' and due<=now() for update of m skip locked`,
      )
    ).rows;
    if (!m) return;
    // A crashed worker may have reserved its final attempt without recording a response.
    if (m.attempts >= maxAttempts) {
      await tx.execute(
        sql`update mail_jobs set state='failed' where id=${job} and workspace_id=${id} and state='queued'`,
      );
      return false;
    }
    const skip = async () => {
      await tx.execute(
        sql`update mail_jobs set state='skipped' where id=${job}`,
      );
    };
    const sender =
      m.kind === "receipt"
        ? { from: process.env.EMAIL_FROM, replyTo: undefined, address: "" }
        : senderFor(id);
    if (
      !sender ||
      (m.kind !== "receipt" && m.kind !== "confirm" && !campaignReady(id))
    )
      return skip();
    let branchTag = "",
      matched = false;
    const base = process.env.APP_URL;
    const link = (action: string) =>
      base +
      "/join/" +
      action +
      "?" +
      new URLSearchParams({
        id,
        target: m.target,
        code: proof(action, id, m.target),
      });
    let html: string | undefined, plain: string | undefined;
    let subject,
      url,
      label,
      text,
      marketing = false;
    if (
      m.kind !== "receipt" &&
      (
        await tx.execute(
          sql`select 1 from mail_jobs where workspace_id=${id} and email=${m.email} and state in ('bounced','complained') limit 1`,
        )
      ).rowCount
    )
      return skip();
    if (m.kind === "receipt") {
      const [order] = (
        await tx.execute<{ label: string; amount: number; currency: string }>(
          sql`select label,amount,currency from purchases where id=${m.target} and email=${m.email} and paid_at is not null and revoked_at is null and downloaded_at is null and expires>now()`,
        )
      ).rows;
      if (!order) return skip();
      subject = "Your file is ready";
      label = "Get your file";
      url = base + "/join/download?code=" + proof("download", id, m.target);
      text =
        order.label +
        " · " +
        order.currency +
        " " +
        (order.amount / 100).toFixed(2) +
        " paid. Download once within seven days of purchase.";
    } else if (m.kind === "confirm") {
      if (
        !m.published ||
        !m.optin ||
        !(
          await tx.execute(
            sql`select from signups where id=${m.target} and email=${m.email} and created_at>now()-interval '24 hours'`,
          )
        ).rowCount
      )
        return skip();
      subject = "Confirm your subscription";
      label = "Review subscription";
      url = link("confirm");
      text =
        "Confirm within 24 hours to receive email from " +
        m.name +
        ". If you did not request this, ignore this email.";
    } else if (m.campaign) {
      if (!m.published || !m.optin) return skip();
      const [letter] = (
        await tx.execute<{
          subject: string;
          body: string;
          settings: unknown;
          name: string;
        }>(sql`
 select c.subject,c.body,c.settings,s.name from campaigns c join subscribers s using(workspace_id)
 where c.workspace_id=${id} and c.id=${m.campaign} and c.scheduled<=now() and c.scheduled>now()-interval '24 hours'
 and c.cancelled is null and s.id=${m.target} and s.email=${m.email} and s.status='Subscribed' and s.consent is not null`)
      ).rows;
      if (!letter) return skip();
      const style = options.parse(letter.settings);
      subject = m.variant === "B" ? style.alternate : letter.subject;
      text = personalize(letter.body, letter.name);
      const href =
        style.destination === "Store"
          ? base +
            "/s/" +
            m.handle +
            "?ref=" +
            m.campaign +
            "." +
            proof("newsletter-" + m.variant, id, m.campaign)
          : style.link;
      html = renderLetter(
        style,
        m.name,
        subject,
        text,
        href,
        link("unsubscribe"),
        sender.address!,
      );
      plain = [
        m.name,
        subject,
        text,
        style.button ? style.button + " " + href : "",
        sender.address,
        "Unsubscribe " + link("unsubscribe"),
      ]
        .filter(Boolean)
        .join("\n\n");
      marketing = true;
      label = "Unsubscribe";
      url = link("unsubscribe");
    } else {
      const index = ["welcome0", "welcome2", "welcome5"].indexOf(m.kind);
      if (!m.optin || !m.published || index < 0) return skip();
      const [subscriber] = (
        await tx.execute<{ labels: string[]; name: string }>(
          sql`select labels,name from subscribers where workspace_id=${id} and id=${m.target} and status='Subscribed' and consent is not null and email=${m.email} and not exists(select from purchases where workspace_id=${id} and email=${m.email} and paid_at is not null)`,
        )
      ).rows;
      if (!subscriber) return skip();
      const flow = journey.parse(m.journey);
      const branch = index ? flow.branches[index - 1] : undefined;
      branchTag = branch?.tag || "";
      matched = !!branchTag && subscriber.labels.includes(branchTag);
      const message = matched ? branch?.message : m.welcome[index];
      if (!message) return skip();
      marketing = true;
      subject =
        (matched && branch?.subject) ||
        flow.subjects[index] ||
        ["Welcome", "A note for you", "Next steps"][index];
      text = personalize(message, subscriber.name);
      const gift = index === 0 ? flow.gift : "";
      html = renderLetter(
        options.parse({ button: gift ? "Get your resource" : "" }),
        m.name,
        subject,
        text,
        gift,
        link("unsubscribe"),
        sender.address!,
      );
      plain = [
        subject,
        text,
        gift,
        sender.address,
        "Unsubscribe " + link("unsubscribe"),
      ]
        .filter(Boolean)
        .join("\n\n");
      label = "Unsubscribe";
      url = link("unsubscribe");
    }
    await tx.execute(
      sql`update mail_jobs set attempts=attempts+1,due=now()+interval '5 minutes' where id=${job}`,
    );
    return {
      attempts: m.attempts + 1,
      branchTag,
      matched,
      person: marketing ? m.target : null,
      body: {
        from: sender.from,
        ...(sender.replyTo ? { reply_to: sender.replyTo } : {}),
        to: [m.email],
        subject: subject + " · " + m.name.replace(/[\r\n]/g, " "),
        ...(plain ? { text: plain } : {}),
        html:
          html ??
          '<div style="max-width:520px;margin:auto;font:16px/1.6 Arial;color:#202532"><strong>' +
            escape(m.name) +
            "</strong><h1>" +
            escape(subject) +
            "</h1><p>" +
            escape(text) +
            '</p><a href="' +
            escape(url) +
            '">' +
            label +
            "</a>" +
            (marketing && sender.address
              ? "<p>" + escape(sender.address) + "</p>"
              : "") +
            "</div>",
        ...(marketing
          ? {
              headers: {
                "List-Unsubscribe":
                  "<" +
                  url.replace(
                    "/join/unsubscribe?",
                    "/api/audience/unsubscribe?",
                  ) +
                  ">",
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
              },
            }
          : {}),
        tags: [
          {
            name: "category",
            value: m.campaign
              ? "campaign"
              : marketing
                ? "welcome"
                : "transactional",
          },
        ],
      },
    };
  });
  if (payload === false) {
    reportFailure("mail.exhausted", undefined);
    return false;
  }
  if (!payload) return;
  let provider: string | null = null;
  let throttled = false,
    retrySeconds = 300;
  try {
    if (payload.person) {
      const active = await checkKitConsent(actor, id, payload.person, send);
      const allowed =
        active &&
        (await run(
          async (tx) =>
            (
              await tx.execute(sql`select 1 from subscribers s join mail_jobs m on m.target=s.id and m.workspace_id=s.workspace_id
 join shops p on p.workspace_id=s.workspace_id left join campaigns c on c.id=m.campaign
 where s.workspace_id=${id} and s.id=${payload.person} and s.status='Subscribed' and s.email=m.email and s.consent is not null and m.id=${job} and m.state='queued' and m.attempts=${payload.attempts} and p.published and p.optin and c.cancelled is null and ${eligible}
 and (${payload.branchTag}::text='' or (${payload.branchTag}=any(s.labels))=${payload.matched})
 and (m.campaign is not null or not exists(select from purchases o where o.workspace_id=s.workspace_id and o.email=s.email and o.paid_at is not null))`)
            ).rowCount,
        ));
      if (!allowed) {
        await run((tx) =>
          tx.execute(
            sql`update mail_jobs set state='skipped' where id=${job} and workspace_id=${id} and state='queued' and attempts=${payload.attempts}`,
          ),
        );
        return;
      }
    }
    const res = await send("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json",
        "Idempotency-Key": job,
      },
      body: JSON.stringify(payload.body),
    });
    if (res.status === 429) {
      throttled = true;
      const retry = res.headers.get("retry-after")?.trim() || "";
      const seconds = /^\d+$/.test(retry)
        ? Number(retry)
        : Math.ceil((Date.parse(retry) - Date.now()) / 1000);
      if (Number.isFinite(seconds))
        retrySeconds = Math.max(300, Math.min(seconds, 86400));
    }
    if (!res.ok) reportFailure("mail.rejected", undefined);
    if (res.ok)
      provider = z
        .string()
        .min(1)
        .max(200)
        .parse((await res.json()).id);
  } catch (failure) {
    reportFailure("mail.send", failure);
  }
  const ok = !!provider;
  await run((tx) =>
    tx.execute(
      sql`update mail_jobs set provider_id=${provider},due=case when ${throttled} then now()+${retrySeconds}*interval '1 second' else due end,state=${ok ? "sent" : payload.attempts >= maxAttempts ? "failed" : "queued"} where id=${job} and workspace_id=${id} and state='queued' and attempts=${payload.attempts}`,
    ),
  );
  return throttled ? ("throttled" as const) : ok;
}

// One unavailable workspace must not prevent unrelated deliveries in this batch.
export async function deliverBatch(
  jobs: Job[],
  stop = Infinity,
  deliver: (job: Job) => Promise<boolean | "throttled" | undefined> = dispatch,
) {
  let failed = false,
    next = 0;
  for (const job of jobs) {
    if (next >= stop || Date.now() >= stop) break;
    if (next > Date.now())
      await new Promise((resolve) => setTimeout(resolve, next - Date.now()));
    if (Date.now() >= stop) break;
    try {
      const result = await deliver(job);
      // A provider-wide throttle should leave the rest of the queue unclaimed.
      if (result === "throttled") return false;
      if (result !== undefined) next = Date.now() + 500;
      if (result === false) failed = true;
    } catch (error) {
      reportFailure("mail.job", error);
      failed = true;
    }
  }
  return !failed;
}
