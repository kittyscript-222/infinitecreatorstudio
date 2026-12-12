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
export async function report(
  actor: string,
  host: string,
  change?: { op: string; value: string },
) {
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
    if (change) {
      const { op, value } = change;
      if (["paid", "void"].includes(op) && z.uuid().safeParse(value).success)
        await tx.execute(
          sql`update sales set status=${op} where id=${value} and status='pending' and kind<>'store'`,
        );
      else if (codeSchema.safeParse(value).success) {
        if (op === "create")
          await tx.execute(
            sql`insert into partners(code) values(${value}) on conflict do nothing`,
          );
        if (op === "pause" || op === "resume")
          await tx.execute(
            sql`update partners set active=${op === "resume"} where code=${value}`,
          );
      }
    }
    await tx.execute(
      sql`insert into audit_log(actor,action) values(${actor},${change ? "partners." + change.op.slice(0, 10) + "." + change.value.slice(0, 40) : "partners.read"})`,
    );
    const partners = (
      await tx.execute<{
        code: string;
        active: boolean;
        rate: number;
        clicks: number;
      }>(
        sql`select p.*,(select count(*)::int from partner_clicks c where c.code=p.code) as clicks from partners p order by code limit 200`,
      )
    ).rows;
    const totals = (
      await tx.execute<{
        affiliate: string;
        currency: string;
        owed: number;
        paid: number;
        revenue: number;
        orders: number;
      }>(
        sql`select affiliate,currency,coalesce(sum(commission) filter(where status='pending'),0)::float8 owed,coalesce(sum(commission) filter(where status='paid'),0)::float8 paid,sum(amount)::float8 revenue,count(*)::int orders from sales where affiliate is not null and kind<>'store' and status<>'void' group by affiliate,currency`,
      )
    ).rows;
    const sales = (
      await tx.execute<{
        id: string;
        kind: string;
        currency: string;
        amount: number;
        commission: number;
        affiliate: string;
        status: string;
        created_at: Date;
      }>(
        sql`select id,kind,currency,amount,commission,affiliate,status,created_at from sales order by created_at desc limit 100`,
      )
    ).rows;
    return { partners, totals, sales };
  });
}
