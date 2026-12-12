import { Resolver } from "node:dns/promises";
import { sql } from "drizzle-orm";
import { db, scopedDb } from "../db/scoped";
import { customHost } from "../hostname";
type Binding = {
  hostname: string;
  challenge: string;
  verified_until: Date | null;
  checked_at: Date | null;
  target: string | null;
};
export function domains(user: string, w: string) {
  const { run } = scopedDb(user, w);
  return {
    read: () =>
      run(
        async (tx) =>
          (
            await tx.execute<Binding>(
              sql`select * from storefront_domains where workspace_id=${w}`,
            )
          ).rows[0],
      ),
    add: (value: string) =>
      run(async (tx, role) => {
        const h = value.trim().toLowerCase();
        if (role !== "owner" || !customHost(h)) return false;
        return !!(
          await tx.execute(
            sql`insert into storefront_domains(workspace_id,hostname) values(${w},${h}) on conflict do nothing`,
          )
        ).rowCount;
      }),
    remove: (token: string) =>
      run(
        async (tx) =>
          !!(
            await tx.execute(
              sql`delete from storefront_domains where workspace_id=${w} and challenge=${token}`,
            )
          ).rowCount,
      ),
    verify: async (
      resolver: Pick<Resolver, "resolveTxt" | "resolveCname"> = new Resolver({
        timeout: 2500,
        tries: 2,
      }),
    ) => {
      const target = process.env.STOREFRONT_CNAME;
      if (!target) return false;
      const d = await run(
        async (tx) =>
          (
            await tx.execute<Binding>(
              sql`update storefront_domains set checked_at=now() where workspace_id=${w} and (checked_at is null or checked_at<now()-interval '5 minutes') returning *`,
            )
          ).rows[0],
      );
      if (!d || !customHost(d.hostname)) return false;
      let ok = false;
      try {
        const [txt, cn] = await Promise.all([
          resolver.resolveTxt("_ics." + d.hostname + "."),
          resolver.resolveCname(d.hostname + "."),
        ]);
        ok =
          txt.some((row) => row.join("") === "ics=" + d.challenge) &&
          cn.length === 1 &&
          cn[0].toLowerCase().replace(/\.$/, "") === target;
      } catch (err) {
        if (
          !["ENODATA", "ENOTFOUND"].includes(
            (err as NodeJS.ErrnoException).code || "",
          )
        )
          throw err;
      }
      const saved = await run((tx) =>
        tx.execute(
          sql`update storefront_domains set target=${target},verified_until=case when ${ok} then now()+interval '48 hours' else null end where workspace_id=${w} and challenge=${d.challenge}`,
        ),
      );
      return ok && !!saved.rowCount;
    },
  };
}
export async function domainStore(host: string) {
  if (!customHost(host)) return;
  return (
    await db.execute<{ workspace: string; actor: string; handle: string }>(
      sql`select * from domain_store(${host},${process.env.STOREFRONT_CNAME})`,
    )
  ).rows[0];
}
