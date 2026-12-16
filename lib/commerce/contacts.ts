import { sql } from "drizzle-orm";
import { z } from "zod";
import { parse } from "csv-parse/sync";
import { scopedDb } from "../db/scoped";
import { tag } from "./letters";
const contact = z.object({
  email: z.email().max(254).toLowerCase(),
  name: z.string().max(100),
  labels: z.array(tag.pipe(z.string().min(1))).max(10),
  attributes: z.record(
    z.string().regex(/^[a-z][a-z0-9_]{0,29}$/),
    z.string().max(120),
  ),
});
export function readContacts(csv: string) {
  if (csv.length > 150000) throw Error("Limit");
  const [raw, ...records] = parse(csv, {
    bom: true,
    trim: true,
    skip_empty_lines: true,
    max_record_size: 4000,
  }) as string[][];
  const keys = raw.map((k) => k.toLowerCase().replaceAll(" ", "_"));
  if (
    !keys.includes("email") ||
    new Set(keys).size !== keys.length ||
    keys.length > 10 ||
    !records.length ||
    records.length > 500 ||
    keys.some(
      (k) =>
        !["email", "first_name", "tags", "status"].includes(k) &&
        !/^field_[a-z][a-z0-9_]{0,29}$/.test(k),
    )
  )
    throw Error("Columns");
  const seen = new Set<string>();
  return records.map((row) => {
    const r = Object.fromEntries(keys.map((key, i) => [key, row[i].trim()]));
    if (
      keys.includes("status") &&
      !["active", "subscribed", "confirmed"].includes(r.status.toLowerCase())
    )
      throw Error("Consent");
    const item = contact.parse({
      email: r.email,
      name: r.first_name || "",
      labels: (r.tags || "").split("|").filter(Boolean),
      attributes: Object.fromEntries(
        keys
          .filter((k) => k.startsWith("field_"))
          .map((k) => [k.slice(6), r[k]]),
      ),
    });
    if (seen.has(item.email)) throw Error("Duplicate");
    seen.add(item.email);
    return item;
  });
}
export function contacts(user: string, w: string) {
  const { run } = scopedDb(user, w);
  return {
    importCsv: (csv: string, source: string, confirmed: boolean) =>
      run(async (tx, role) => {
        if (
          role === "member" ||
          !confirmed ||
          source.trim().length < 3 ||
          source.length > 150
        )
          return;
        const data = readContacts(csv);
        const added =
          await tx.execute(sql`insert into subscribers(workspace_id,email,name,status,source,consent,labels,attributes)
 select ${w},email,name,'Subscribed',${source.trim()},now(),labels,attributes from jsonb_to_recordset(${JSON.stringify(data)}::jsonb) as r(email text,name text,labels text[],attributes jsonb)
 on conflict do nothing`);
        return { added: added.rowCount ?? 0, total: data.length };
      }),
    update: (id: string, labels: string) =>
      run(async (tx, role) => {
        const values = z
          .array(tag.pipe(z.string().min(1)))
          .max(10)
          .safeParse(
            labels
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
          );
        if (
          role === "member" ||
          !z.uuid().safeParse(id).success ||
          !values.success
        )
          return false;
        return !!(
          await tx.execute(
            sql`update subscribers set labels=array(select jsonb_array_elements_text(${JSON.stringify([...new Set(values.data)])}::jsonb)) where workspace_id=${w} and id=${id}`,
          )
        ).rowCount;
      }),
    stats: () =>
      run(
        async (tx) =>
          (
            await tx.execute<{
              active: number;
              inactive: number;
              tags: string[];
            }>(
              sql`select count(*) filter(where status='Subscribed' and consent is not null)::int active,count(*) filter(where status='Unsubscribed')::int inactive,array(select distinct unnest(labels) as t from subscribers where workspace_id=${w} and status='Subscribed' order by t limit 100) tags from subscribers where workspace_id=${w}`,
            )
          ).rows[0],
      ),
  };
}
