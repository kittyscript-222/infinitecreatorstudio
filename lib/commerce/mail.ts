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
export const campaignReady = () =>
  deliveryReady() &&
  process.env.CAMPAIGNS_ENABLED === "true" &&
  mailWebhookReady() &&
  !!process.env.MAILING_ADDRESS?.trim();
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
    const skip = async () => {
      await tx.execute(
        sql`update mail_jobs set state='skipped' where id=${job}`,
      );
    };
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
      if (!campaignReady() || !m.published || !m.optin) return skip();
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
        process.env.MAILING_ADDRESS!,
      );
      plain = [
        m.name,
        subject,
        text,
        style.button ? style.button + " " + href : "",
        process.env.MAILING_ADDRESS,
        "Unsubscribe " + link("unsubscribe"),
      ]
        .filter(Boolean)
        .join("\n\n");
      marketing = true;
      label = "Unsubscribe";
      url = link("unsubscribe");
    } else {
      const index = ["welcome0", "welcome2", "welcome5"].indexOf(m.kind);
      if (
        !m.optin ||
        !m.published ||
        !m.welcome[index] ||
        !(
          await tx.execute(
            sql`select from subscribers where id=${m.target} and status='Subscribed' and email=${m.email} and not exists(select from purchases where workspace_id=${id} and email=${m.email} and paid_at is not null)`,
          )
        ).rowCount
      )
        return skip();
      marketing = true;
      const flow = journey.parse(m.journey);
      subject =
        flow.subjects[index] ||
        ["Welcome", "A note for you", "Next steps"][index];
      if (index === 0 && flow.gift) {
        html = renderLetter(
          options.parse({ button: "Get your resource" }),
          m.name,
          subject,
          m.welcome[index],
          flow.gift,
          link("unsubscribe"),
          process.env.MAILING_ADDRESS || "",
        );
        plain = [
          subject,
          m.welcome[index],
          flow.gift,
          process.env.MAILING_ADDRESS,
          "Unsubscribe " + link("unsubscribe"),
        ].join("\n\n");
      }
      text = m.welcome[index];
      label = "Unsubscribe";
      url = link("unsubscribe");
    }
    await tx.execute(
      sql`update mail_jobs set attempts=attempts+1,due=now()+interval '5 minutes' where id=${job}`,
    );
    return {
      attempts: m.attempts + 1,
      person: marketing ? m.target : null,
      body: {
        from: process.env.EMAIL_FROM,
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
            (marketing && process.env.MAILING_ADDRESS
              ? "<p>" + escape(process.env.MAILING_ADDRESS) + "</p>"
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
  if (!payload) return;
  let provider: string | null = null;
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
 and (m.campaign is not null or not exists(select from purchases o where o.workspace_id=s.workspace_id and o.email=s.email and o.paid_at is not null))`)
            ).rowCount,
        ));
      if (!allowed) {
        await run((tx) =>
          tx.execute(
            sql`update mail_jobs set state='skipped' where id=${job} and attempts=${payload.attempts}`,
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
      sql`update mail_jobs set provider_id=${provider},state=${ok ? "sent" : payload.attempts >= 4 ? "failed" : "queued"} where id=${job} and attempts=${payload.attempts}`,
    ),
  );
  return ok;
}
