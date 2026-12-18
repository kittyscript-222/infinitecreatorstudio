import { checkPayment } from "./affiliate-payment";
import { stripe } from "./payments";
import { reportFailure } from "../failures";
import type { Tx } from "../db/scoped";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db, identify } from "../db/scoped";
export const codeSchema = z.string().regex(/^[a-z0-9-]{3,40}$/);
export async function affiliate(ticket?: string) {
  if (!z.uuid().safeParse(ticket).success) return "";
  const [r] = (
    await db.execute<{ code: string | null }>(
      sql`select active_partner(${ticket}) as code`,
    )
  ).rows;
  return r?.code || "";
}
export function myPartner(actor: string) {
  return db.transaction(async (tx) => {
    await identify(tx, actor);
    return (
      await tx.execute<{
        code: string;
        decision: string;
        active: boolean;
        clicks: string;
        orders: string;
        currency: string | null;
        owed: string;
        paid: string;
      }>(sql`select * from my_partner() order by currency`)
    ).rows;
  });
}

const newCode = codeSchema.refine((s) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s));
export async function applyPartner(actor: string, code: string) {
  if (!newCode.safeParse(code).success) return false;
  return db.transaction(async (tx) => {
    await identify(tx, actor);
    return (
      await tx.execute<{ ok: boolean }>(
        sql`select apply_partner(${code}) as ok`,
      )
    ).rows[0].ok;
  });
}

function operator<T>(actor: string, host: string, fn: (tx: Tx) => Promise<T>) {
  if (!host || host !== process.env.ADMIN_HOST) throw Error("Access denied");
  return db.transaction(async (tx) => {
    await identify(tx, actor);
    if (
      !(
        await tx.execute(
          sql`select from users where id=${actor} and is_platform_admin and not disabled for share`,
        )
      ).rowCount
    )
      throw Error("Access denied");
    return fn(tx);
  });
}

const changes = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("create"),
    value: newCode,
    email: z.email().max(254),
  }),
  z.object({
    op: z.enum(["approve", "decline", "pause", "resume"]),
    value: codeSchema,
  }),
  z.object({ op: z.literal("check"), value: z.uuid() }),
  z.object({
    op: z.enum(["paid", "void"]),
    value: z.uuid(),
    reference: z.string().trim().min(3).max(100),
    amount: z.coerce.number().int().nonnegative(),
  }),
]);
type Result = { error: string } | { notice: string };
const stale = {
  error: "This entry changed. Refresh and check its current status.",
};
export async function managePartner(
  actor: string,
  host: string,
  input: unknown,
  api = stripe(),
): Promise<Result> {
  const parsed = changes.safeParse(input);
  if (!parsed.success)
    return {
      error: "Check the code, email or settlement details and try again.",
    };
  const data = parsed.data;
  const { op, value } = data;
  let payment: Awaited<ReturnType<typeof checkPayment>>;
  if (op === "paid" || op === "check") {
    const sale = await operator(
      actor,
      host,
      async (tx) =>
        (
          await tx.execute<{
            object_id: string;
            amount: number;
            currency: string;
          }>(
            sql`select object_id,amount,currency from sales where id=${value} and kind<>'store' and affiliate is not null and status in ('pending','paid')`,
          )
        ).rows[0],
    );
    if (!sale) return stale;
    if (!api)
      return { error: "Stripe is unavailable. No payment was recorded." };
    try {
      payment = await checkPayment(api, sale);
    } catch (error) {
      reportFailure("affiliate.payment", error);
    }
    if (!payment)
      return {
        error:
          "Could not verify the charge. Review the invoice in Stripe before settling.",
      };
  }
  return operator(actor, host, async (tx) => {
    const audit = (action: string) =>
      tx.execute(
        sql`insert into audit_log(actor,action) values(${actor},${"partners." + action + "." + value})`,
      );
    if (data.op === "create") {
      const created = await tx.execute(
        sql`insert into partners(code,contact) values(${value},${data.email.toLowerCase()}) on conflict do nothing`,
      );
      if (!created.rowCount)
        return {
          error:
            "This code or email is already registered. Check the directory.",
        };
      await audit(op);
      return { notice: "Affiliate added. Copy the link in the directory." };
    }
    if (
      op === "approve" ||
      op === "decline" ||
      op === "pause" ||
      op === "resume"
    ) {
      const updated =
        op === "pause" || op === "resume"
          ? await tx.execute(
              sql`update partners set active=${op === "resume"} where code=${value} and decision='approved' and active=${op === "pause"}`,
            )
          : await tx.execute(
              sql`update partners set active=${op === "approve"},decision=${op === "approve" ? "approved" : "declined"} where code=${value} and (decision='pending' or (decision='declined' and ${op === "approve"}))`,
            );
      if (!updated.rowCount) return stale;
      await audit(op);
      return { notice: "Affiliate status updated." };
    }
    if (payment) {
      const checked = (
        await tx.execute<{
          commission: number;
          paid_amount: number;
          status: string;
        }>(sql`
    update sales set checked_at=now(),refunded=${payment.refunded},disputed=${payment.disputed},
     commission=round((amount-${payment.refunded})::numeric/5)
    where id=${value} and affiliate is not null and kind<>'store' and status in ('pending','paid')
     and refunded<=${payment.refunded} returning commission,paid_amount,status`)
      ).rows[0];
      if (!checked) return stale;
      await audit("check");
      if (payment.disputed)
        return {
          error:
            "Stripe flagged a dispute. Review this sale before any payout.",
        };
      if (checked.paid_amount > checked.commission)
        return {
          error:
            "A refund reduced this paid commission. Reconcile the difference with the affiliate.",
        };
      if (op === "check")
        return {
          notice: payment.refunded
            ? "Refund deducted. Check the updated commission."
            : "Charge verified with Stripe.",
        };
    }
    if (data.op !== "paid" && data.op !== "void") return stale;
    const updated =
      await tx.execute(sql`update sales set status=${op},settlement_ref=${data.reference},settled_at=now(),paid_amount=${op === "paid" ? data.amount : 0}
   where id=${value} and affiliate is not null and kind<>'store' and status='pending'
    and commission=${data.amount} and (${op === "void"} or (commission>0 and not disputed))`);
    if (!updated.rowCount) return stale;
    await audit(op);
    return {
      notice:
        op === "paid" ? "External payout recorded." : "Commission voided.",
    };
  });
}

export const pageSize = 20;
type Totals = {
  affiliate: string | null;
  currency: string;
  orders: number;
  owed: number;
  paid: number;
  revenue: number;
  overpaid: number;
  held: number;
};
export async function report(
  actor: string,
  host: string,
  filters: {
    code?: string;
    status?: string;
    page?: number;
    directory?: number;
    pending?: boolean;
  } = {},
) {
  return operator(actor, host, async (tx) => {
    await tx.execute(
      sql`insert into audit_log(actor,action) values(${actor},'partners.read')`,
    );
    const [overview] = (
      await tx.execute<{
        pending: number;
        active: number;
        clicks: number;
      }>(sql`select
   count(*) filter(where decision='pending')::int pending,count(*) filter(where active)::int active,
   (select count(*)::int from partner_clicks where created_at>=now()-interval '30 days') clicks from partners`)
    ).rows;
    const partners = (
      await tx.execute<{
        code: string;
        contact: string | null;
        active: boolean;
        rate: number;
        decision: string;
        clicks: number;
      }>(sql`
   select p.code,p.contact,p.active,p.rate,p.decision,(select count(*)::int from partner_clicks c where c.code=p.code and c.created_at>=now()-interval '30 days') clicks
   from partners p where (${!filters.pending} or decision='pending') and (${!filters.code} or code=${filters.code || ""})
   order by (decision='pending') desc,created_at desc,code limit ${pageSize + 1} offset ${pageSize * (filters.directory || 0)}`)
    ).rows;
    const totals = (
      await tx.execute<Totals>(sql`
    select affiliate,currency,count(*) filter(where amount>refunded)::int orders,
    sum(amount-refunded)::float8 revenue,
    coalesce(sum(commission) filter(where status='pending' and not disputed),0)::float8 owed,
    coalesce(sum(commission) filter(where status='pending' and disputed),0)::float8 held,
    sum(paid_amount)::float8 paid,sum(greatest(0,paid_amount-commission))::float8 overpaid
    from sales where affiliate is not null and kind<>'store' and status<>'void'
    and (${!filters.code} or affiliate=${filters.code || ""})
    group by grouping sets ((affiliate,currency),(currency))
    having grouping(affiliate)=1 or affiliate=any(${sql.param(partners.map((p) => p.code))}::text[])
    order by currency`)
    ).rows;
    const status = filters.status;
    const filter =
      status === "review"
        ? sql`(disputed or paid_amount>commission) and status<>'void'`
        : status === "pending"
          ? sql`status='pending' and not disputed and commission>0`
          : status === "paid" || status === "void"
            ? sql`status=${status}`
            : status === "all"
              ? sql`true`
              : sql`affiliate is not null and kind<>'store'`;
    const sales = (
      await tx.execute<{
        id: string;
        object_id: string;
        kind: string;
        currency: string;
        amount: number;
        commission: number;
        affiliate: string | null;
        status: string;
        created_at: string;
        checked_at: string | null;
        refunded: number;
        disputed: boolean;
        paid_amount: number;
        settled_at: string | null;
        settlement_ref: string | null;
      }>(sql`select id,object_id,kind,currency,amount,commission,affiliate,status,created_at,checked_at,refunded,disputed,paid_amount,settled_at,settlement_ref
    from sales where (${!filters.code} or affiliate=${filters.code || ""}) and ${filter}
    order by created_at desc,id limit ${pageSize + 1} offset ${pageSize * (filters.page || 0)}`)
    ).rows;
    return { partners, totals, sales, overview };
  });
}

export function partnerStatement(actor: string) {
  return db.transaction(async (tx) => {
    await identify(tx, actor);
    return (
      await tx.execute<{
        period: string;
        currency: string;
        sales: string;
        earned: string;
        paid: string;
        first_sales: string;
      }>(sql`select * from partner_statement() order by period desc,currency`)
    ).rows;
  });
}
