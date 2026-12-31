import { sql } from "drizzle-orm";
import { storedBrain } from "../intelligence";
import { guideProfile, type GuideProfile } from "../guide-profile";
import { scopedDb, type Tx } from "./scoped";

// Four 1,200-character answers fit under the 50 KB JSONB limit even with
// six-byte JSON escapes. All pieces share the account brain's revision lock.
const groups = 8;
const key = (i: number, account?: string, prior = false) =>
  `studio/${prior ? "prior" : "guide"}/${i}/${account ?? "all"}`;
function pieces(account?: string, prior = false) {
  return Array.from({ length: groups }, (_, i) => key(i, account, prior));
}
type Row = { brand: string; kit: Record<string, unknown>; revision: number };
function unpack(rows: Row[], account?: string, prior = false) {
  const parts = pieces(account, prior).map(
    (k) => rows.find((r) => r.brand === k)?.kit,
  );
  if (!parts.some(Boolean)) return null;
  if (!parts.every((p) => p?.version === 1 && p.fields))
    throw Error("Incomplete Guide profile");
  return guideProfile.parse({
    ...parts[0],
    fields: Object.assign({}, ...parts.map((p) => p!.fields)),
  });
}
export function readGuideBrain(
  user: string,
  workspace: string,
  account?: string,
) {
  return scopedDb(user, workspace).run(async (tx, role) => {
    if (role === "member")
      return { value: null, revision: 0, guide: null, previous: null };
    const main = "studio/brain/" + (account ?? "all");
    const keys = [main, ...pieces(account), ...pieces(account, true)];
    const { rows } = await tx.execute<Row>(
      sql`select brand,kit,revision from account_kits where workspace_id=${workspace} and brand in (${sql.join(
        keys.map((k) => sql`${k}`),
        sql`,`,
      )})`,
    );
    const row = rows.find((r) => r.brand === main);
    return {
      value: row ? storedBrain.parse(row.kit.value) : null,
      revision: row?.revision ?? 0,
      guide: unpack(rows, account),
      previous: unpack(rows, account, true),
    };
  });
}

export async function writeGuideProfile(
  tx: Tx,
  workspace: string,
  account: string | undefined,
  profile: GuideProfile,
) {
  const { fields, ...header } = profile;
  const parts = pieces(account).map((k, i) => {
    const slice = Object.fromEntries(
      Object.entries(fields).filter(([id]) => Math.floor(+id / 4) === i),
    );
    const value = JSON.stringify({
      ...(i ? { version: 1 } : header),
      fields: slice,
    });
    return sql`(${workspace}::uuid,${k}::text,${value}::jsonb,${key(i, account, true)}::text)`;
  });
  // Keep one complete earlier version. Re-importing identical answers doesn't displace it.
  await tx.execute(sql`with incoming(workspace_id,brand,kit,backup) as (values ${sql.join(parts, sql`,`)}),
 old as (select k.workspace_id,k.kit,i.backup,k.kit<>i.kit changed from account_kits k join incoming i using(workspace_id,brand))
 insert into account_kits(workspace_id,brand,kit)
 select workspace_id,brand,kit from incoming
 union all select workspace_id,backup,kit from old where exists(select from old where changed)
 on conflict(workspace_id,brand) do update set kit=excluded.kit,revision=account_kits.revision+1`);
}
