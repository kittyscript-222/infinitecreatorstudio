import { journey } from "./letters";
import { cleanUpload } from "../scanner";
import { reserve } from "../db/limits";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db, scopedDb, digest } from "../db/scoped";
import { themes } from "../themes";
export async function resolve(
  mode: "public" | "internal" | "customer" | "account" | "token",
  key: string,
) {
  if (
    !key ||
    key.length > 100 ||
    (mode === "internal" && !z.uuid().safeParse(key).success)
  )
    return;
  const [row] = (
    await db.execute<{ workspace: string; actor: string }>(
      sql`select * from shop_actor(${mode},${key})`,
    )
  ).rows;
  if (row)
    return {
      id: row.workspace,
      user: row.actor,
      run: scopedDb(row.actor, row.workspace).run,
    };
}
export const pageSchema = z.object({
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{2,39}$/)
    .refine((x) => x !== "thanks"),
  name: z.string().trim().min(1).max(80),
  headline: z.string().trim().min(1).max(150),
  bio: z.string().trim().max(600),
  theme: z.string().refine((t) => themes.some((x) => x.name === t)),
  published: z.boolean(),
  optin: z.boolean(),
  journey: journey.prefault({}),
  welcome: z.array(z.string().trim().max(1200)).length(3),
});
export type Shop = z.infer<typeof pageSchema> & {
  account: string | null;
  ready: boolean;
  revision: number;
};
export type Product = {
  id: string;
  name: string;
  price: number;
  currency: string;
  details: string;
  file: string;
  filename: string;
};
export type Order = {
  origin_post: string | null;
  origin_title: string | null;
  id: string;
  label: string;
  currency: string;
  amount: number;
  paid_at: Date;
  revoked_at: Date | null;
  downloaded_at: Date | null;
};
export function money(price: number, currency: string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
    price / 100,
  );
}
export function store(user: string, id: string) {
  const { run } = scopedDb(user, id);
  return {
    read: () =>
      run(async (tx) => {
        const [page] = (
          await tx.execute<Shop>(
            sql`select * from shops where workspace_id=${id}`,
          )
        ).rows;
        const products = (
          await tx.execute<Product>(
            sql`select o.id,o.name,o.price,o.currency,o.details,f.id as file,f.filename from offers o join product_files f on f.workspace_id=o.workspace_id and f.offer_id=o.id and f.active where o.workspace_id=${id} and not o.archived and o.price>0 order by o.created_at desc`,
          )
        ).rows;
        return { page, products };
      }),
    save: (data: unknown, rev: number) =>
      run(async (tx, role) => {
        const parsed = pageSchema.safeParse(data);
        if (!parsed.success || role === "member") return false;
        const p = parsed.data;
        const letters = sql`array[${sql.join(
          p.welcome.map((x) => sql`${x}::text`),
          sql`,`,
        )}]`;
        const saved = rev
          ? await tx.execute(
              sql`update shops set handle=${p.handle},name=${p.name},headline=${p.headline},bio=${p.bio},theme=${p.theme},published=${p.published},optin=${p.optin},welcome=${letters},journey=${JSON.stringify(p.journey)}::jsonb,revision=revision+1 where workspace_id=${id} and revision=${rev}`,
            )
          : await tx.execute(
              sql`insert into shops(workspace_id,handle,name,headline,bio,theme,published,optin,welcome,journey) values(${id},${p.handle},${p.name},${p.headline},${p.bio},${p.theme},${p.published},${p.optin},${letters},${JSON.stringify(p.journey)}::jsonb) on conflict do nothing`,
            );
        return saved.rowCount === 1;
      }),
    file: async (offer: string, file?: File) => {
      if (!z.uuid().safeParse(offer).success) return false;
      if (file && !(await run(async (_, role) => role !== "member")))
        return false;
      let bytes: Buffer | undefined;
      if (file) {
        if (
          !file.size ||
          file.size > 750000 ||
          !/^.{1,100}\.pdf$/i.test(file.name)
        )
          return false;
        bytes = Buffer.from(await file.arrayBuffer());
        if (
          bytes.subarray(0, 5).toString() !== "%PDF-" ||
          !bytes.subarray(-1024).includes("%%EOF") ||
          !(await reserve("document", id)) ||
          !(await cleanUpload(bytes))
        )
          return false;
      }
      return run(async (tx, role) => {
        if (role === "member" || !z.uuid().safeParse(offer).success)
          return false;
        const [item] = (
          await tx.execute(
            sql`select id from offers where workspace_id=${id} and id=${offer} and not archived and price>0 for update`,
          )
        ).rows;
        if (!item) return false;
        await tx.execute(
          sql`update product_files set active=false where workspace_id=${id} and offer_id=${offer} and active`,
        );
        if (bytes && file)
          await tx.execute(
            sql`insert into product_files(workspace_id,offer_id,filename,bytes) values(${id},${offer},${file.name.replace(/[^\w.-]/g, "_")},${bytes})`,
          );
        await tx.execute(
          sql`delete from product_files f where workspace_id=${id} and offer_id=${offer} and not active and not exists(select from purchases p where p.file_id=f.id)`,
        );
        return true;
      });
    },
    byPost: (ids: string[]) =>
      run(async (tx, role) => {
        if (role === "member" || !ids.length) return [];
        return (
          await tx.execute<{
            post: string;
            amount: string;
            currency: string;
            n: number;
          }>(
            sql`select origin_post as post,sum(amount)::text as amount,currency,count(*)::int as n from purchases where workspace_id=${id} and paid_at is not null and revoked_at is null
              and exists (select 1 from post_results p where p.workspace_id=purchases.workspace_id and p.id=purchases.origin_post and p.published<=purchases.paid_at)
              and origin_post in (${sql.join(
                ids.map((i) => sql`${i}::uuid`),
                sql`, `,
              )}) group by origin_post,currency order by currency`,
          )
        ).rows;
      }),
    orders: () =>
      run(
        async (tx) =>
          (
            await tx.execute<Order>(
              sql`select o.id,o.label,o.currency,o.amount,o.paid_at,o.revoked_at,o.downloaded_at,o.origin_post,p.title as origin_title from purchases o left join post_results p on p.workspace_id=o.workspace_id and p.id=o.origin_post where o.workspace_id=${id} and paid_at is not null order by paid_at desc limit 50`,
            )
          ).rows,
      ),
    revoke: (order: string) =>
      run(async (tx) => {
        await tx.execute(
          sql`update purchases set revoked_at=now(),token_hash=null where workspace_id=${id} and id=${order} and paid_at is not null`,
        );
      }),
  };
}
export async function download(token: string) {
  if (!/^[\w-]{43}$/.test(token)) return;
  const hash = digest(token),
    s = await resolve("token", hash);
  if (!s) return;
  return s.run(
    async (tx) =>
      (
        await tx.execute<{ bytes: Buffer; filename: string }>(
          sql`update purchases p set downloaded_at=now(),token_hash=null from product_files f where p.workspace_id=${s.id} and f.workspace_id=p.workspace_id and f.id=p.file_id and p.token_hash=${hash} and p.paid_at is not null and p.revoked_at is null and p.downloaded_at is null and p.expires>now() returning f.filename,f.bytes`,
        )
      ).rows[0],
  );
}
