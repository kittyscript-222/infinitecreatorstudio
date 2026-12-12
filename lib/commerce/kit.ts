import { sql } from "drizzle-orm";
import { db, scopedDb } from "../db/scoped";
import { openToken, seal } from "../instagram";
import { z } from "zod";
function key() {
  return Buffer.from(process.env.TOKEN_ENCRYPTION_KEY || "", "base64");
}
export function kitReady() {
  return process.env.KIT_SYNC === "true" && key().length === 32;
}
export function kit(user: string, id: string) {
  const { run } = scopedDb(user, id);
  return {
    status: () =>
      run(
        async (tx) =>
          (
            await tx.execute<{ failed: number }>(
              sql`select (select count(*)::int from kit_work where attempts>=6 and due is not null) failed from kit_accounts where workspace_id=${id}`,
            )
          ).rows[0],
      ),
    configure: (token: string | null) =>
      run(async (tx, role) => {
        if (role !== "owner") return false;
        if (token === null) {
          await tx.execute(
            sql`delete from kit_accounts where workspace_id=${id}`,
          );
          return true;
        }
        if (!kitReady() || !/^\S{12,250}$/.test(token)) return false;
        return (
          (
            await tx.execute(
              sql`insert into kit_accounts(workspace_id,sealed) values(${id},${seal(token, key(), "kit:" + id)}) on conflict do nothing`,
            )
          ).rowCount === 1
        );
      }),
  };
}
type Work = { workspace: string; actor: string; person: string };
export async function kitBatch() {
  if (!kitReady()) return [];
  return (await db.execute<Work>(sql`select * from claim_kit()`)).rows;
}
export async function syncKit(
  { workspace: id, actor, person }: Work,
  send: typeof fetch = fetch,
) {
  if (!kitReady()) return;
  const { run } = scopedDb(actor, id);
  const [r] = await run(
    async (tx) =>
      (
        await tx.execute<{
          sealed: string;
          email: string;
          name: string;
          status: string;
          remote: string | null;
        }>(
          sql`select a.sealed,s.email,s.name,s.status,k.remote from kit_work k join kit_accounts a using(workspace_id) join subscribers s on s.id=k.subscriber and s.workspace_id=k.workspace_id where k.subscriber=${person} and k.workspace_id=${id}`,
        )
      ).rows,
  );
  if (!r) return;
  const headers = {
    "X-Kit-Api-Key": openToken(r.sealed, key(), "kit:" + id),
    "Content-Type": "application/json",
  };
  const active = r.status === "Subscribed";
  let remote = r.remote;
  if (active || remote) {
    const res = await send(
      "https://api.kit.com/v4/subscribers" +
        (active ? "" : "/" + remote + "/unsubscribe"),
      {
        method: "POST",
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        body: active
          ? JSON.stringify({
              email_address: r.email,
              first_name: r.name,
              state: "active",
            })
          : undefined,
      },
    );
    if (!res.ok) throw Error("Kit sync deferred");
    if (active)
      remote = z
        .string()
        .regex(/^\d+$/)
        .parse(String((await res.json()).subscriber.id));
  }
  await run((tx) =>
    tx.execute(
      sql`update kit_work k set remote=${remote},attempts=0,due=case when s.status=${r.status} then null else now() end from subscribers s where s.id=k.subscriber and k.subscriber=${person}`,
    ),
  );
}
