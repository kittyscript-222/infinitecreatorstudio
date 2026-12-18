import { submissionIssue } from "./quality";
import { reportFailure } from "../failures";
import { cleanUpload } from "../scanner";
import { reserve } from "./limits";
import { sql, eq, and, inArray, gt } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db, scopedDb } from "./scoped";
import { pieces, releases, instagram, images, users } from "./schema";
import { config, openToken } from "../instagram";
import { enabled, publishCarousel, signMedia } from "../publication";
import { check } from "../ai/model";
export type Job = { job: string; workspace: string; actor_id: string };
export async function due() {
  return (await db.execute<Job>(sql`select * from due_instagram()`)).rows;
}
type Release = typeof releases.$inferSelect;
type Piece = typeof pieces.$inferSelect;
function valid(
  p: Piece | undefined,
  version: number,
  due: Date,
  connection: string,
) {
  return (
    p &&
    !p.archived &&
    (!p.data.brandId || p.data.brandId === connection) &&
    (p.kind === "carousel" || p.kind === "reel") &&
    p.review === "approved" &&
    p.data.platform === "Instagram" &&
    p.version === version &&
    p.scheduledFor?.getTime() === due.getTime() &&
    !check(p.data)
  );
}
export function queue(actor: string, workspace: string) {
  const { run } = scopedDb(actor, workspace);
  const scope = eq(releases.workspaceId, workspace);
  const one = (key: string) => and(scope, eq(releases.id, key));
  const piece = (key: string) =>
    and(eq(pieces.workspaceId, workspace), eq(pieces.id, key));
  const account = (key: string) =>
    and(
      eq(instagram.workspaceId, workspace),
      eq(instagram.id, key),
      gt(instagram.expires, new Date()),
    );
  return {
    get: (pieceId: string, version: number) =>
      run(
        async (tx) =>
          (
            await tx
              .select()
              .from(releases)
              .where(
                and(
                  scope,
                  eq(releases.pieceId, pieceId),
                  eq(releases.version, version),
                ),
              )
          )[0],
      ),
    enqueue: async (
      pieceId: string,
      version: number,
      due: Date,
      connection: string,
      clip?: Buffer,
    ) => {
      if (
        clip &&
        (!(await run(async (_, role) => role !== "member")) ||
          !(await reserve("video", workspace)) ||
          !(await cleanUpload(clip)))
      )
        return false;
      return run(async (tx, role) => {
        if (role === "member" || due <= new Date()) return false;
        const [p] = await tx
          .select()
          .from(pieces)
          .where(piece(pieceId))
          .for("update");
        if (
          !valid(p, version, due, connection) ||
          (p.kind === "reel") !== !!clip ||
          (await submissionIssue(tx, workspace, p.data, connection))
        )
          return false;
        if (clip) {
          if (
            clip.length > 25000000 ||
            clip.length < 32 ||
            clip.subarray(4, 8).toString() !== "ftyp" ||
            !clip.includes("moov") ||
            !clip.includes("mdat")
          )
            return false;
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${workspace},55))`,
          );
          if (
            (
              await tx.execute(
                sql`select from reel_media where workspace_id=${workspace} offset 19 limit 1`,
              )
            ).rowCount
          )
            return false;
        }
        const [a] = await tx
          .select()
          .from(instagram)
          .where(account(connection))
          .for("share");
        if (!a || a.expires <= due) return false;
        const [old] = await tx
          .select()
          .from(releases)
          .where(
            and(
              scope,
              eq(releases.pieceId, pieceId),
              eq(releases.version, version),
            ),
          )
          .for("update");
        const data = {
          connection,
          due,
          actor,
          status: "queued",
          lease: null,
          started: null,
          reason: null,
        };
        const releaseId = old?.id || randomUUID();
        if (old) {
          if (!["cancelled", "failed"].includes(old.status)) return false;
          await tx.update(releases).set(data).where(one(old.id));
        } else
          await tx.insert(releases).values({
            ...data,
            id: releaseId,
            workspaceId: workspace,
            pieceId,
            version,
          });
        if (clip)
          await tx.execute(
            sql`insert into reel_media(release_id,workspace_id,media) values(${releaseId},${workspace},${clip})`,
          );
        return true;
      });
    },
    cancel: (id: string) =>
      run(
        async (tx) =>
          (
            await tx
              .update(releases)
              .set({ status: "cancelled", reason: "Cancelled by a reviewer" })
              .where(
                and(one(id), inArray(releases.status, ["queued", "preparing"])),
              )
              .returning()
          ).length === 1,
      ),
    claim: (id: string, now = new Date()) =>
      run(async (tx, role) => {
        if (role === "member") return;
        const [r] = await tx
          .select()
          .from(releases)
          .where(and(one(id), eq(releases.actor, actor)))
          .for("update", { skipLocked: true });
        if (!r || r.due > now) return;
        if (r.status !== "queued") {
          if (
            ["preparing", "publishing"].includes(r.status) &&
            r.started &&
            +now - +r.started > 900000
          )
            await tx
              .update(releases)
              .set({
                status: r.status === "publishing" ? "unknown" : "failed",
                reason: "Worker interrupted. Verify the Instagram account.",
              })
              .where(one(id));
          return;
        }
        const [p] = await tx.select().from(pieces).where(piece(r.pieceId));
        const [a] = await tx
          .select()
          .from(instagram)
          .where(account(r.connection))
          .for("share");
        const rejection =
          p && (await submissionIssue(tx, workspace, p.data, r.connection));
        if (
          rejection ||
          !a ||
          !valid(p, r.version, r.due, r.connection) ||
          +now - +r.due > 1800000
        ) {
          await tx
            .update(releases)
            .set({
              status: "failed",
              reason: rejection
                ? "Writing rules changed. Review the draft in Studio."
                : "Account expired, content changed or scheduled time missed.",
            })
            .where(one(id));
          return;
        }
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${r.connection},0))`,
        );
        const [counts] = await tx
          .select({
            busy: sql<number>`count(*) filter(where status in ('preparing','publishing'))::int`,
            total: sql<number>`count(*)::int`,
          })
          .from(releases)
          .where(
            and(
              scope,
              eq(releases.connection, r.connection),
              gt(releases.started, new Date(+now - 86400000)),
            ),
          );
        if (counts.busy || counts.total >= 50) return;
        const [job] = await tx
          .update(releases)
          .set({ status: "preparing", lease: randomUUID(), started: now })
          .where(one(id))
          .returning();
        return { job, p, a };
      }),
    media: (id: string, lease: string) =>
      run(async (tx) => {
        const [r] = await tx
          .select()
          .from(releases)
          .where(
            and(
              one(id),
              eq(releases.actor, actor),
              eq(releases.lease, lease),
              inArray(releases.status, ["preparing", "publishing"]),
            ),
          );
        if (!r) return;
        const [p] = await tx.select().from(pieces).where(piece(r.pieceId));
        if (!valid(p, r.version, r.due, r.connection)) return;
        if (p.kind === "reel") {
          const [file] = (
            await tx.execute<{ media: Buffer }>(
              sql`select media from reel_media where release_id=${id} and workspace_id=${workspace}`,
            )
          ).rows;
          if (!file) return;
          return { draft: p.data, video: file.media };
        }
        const photo = p.data.style.photo;
        const [image] = photo
          ? await tx
              .select({ pixels: images.pixels })
              .from(images)
              .where(
                and(eq(images.workspaceId, workspace), eq(images.id, photo)),
              )
          : [];
        if (photo && !image) return;
        return { draft: p.data, pixels: image?.pixels };
      }),
    active: (r: Release, commit = false) =>
      run(async (tx, role) => {
        if (role === "member" || !r.lease) return false;
        const [p] = await tx
          .select()
          .from(pieces)
          .where(piece(r.pieceId))
          .for("share");
        if (
          !valid(p, r.version, r.due, r.connection) ||
          (await submissionIssue(tx, workspace, p.data, r.connection))
        )
          return false;
        const [a] = await tx
          .select({ id: instagram.id })
          .from(instagram)
          .where(account(r.connection))
          .for("share");
        const [u] = await tx
          .select({ disabled: users.disabled })
          .from(users)
          .where(eq(users.id, actor));
        if (!a || !u || u.disabled) return false;
        const predicate = and(
          one(r.id),
          eq(releases.status, "preparing"),
          eq(releases.lease, r.lease),
        );
        if (commit)
          return !!(
            await tx
              .update(releases)
              .set({ status: "publishing" })
              .where(predicate)
              .returning()
          ).length;
        return !!(
          await tx.select({ id: releases.id }).from(releases).where(predicate)
        ).length;
      }),
    finish: (r: Release, remote?: string) =>
      run(async (tx) => {
        if (!r.lease) return;
        const [latest] = await tx
          .select()
          .from(releases)
          .where(and(one(r.id), eq(releases.lease, r.lease)))
          .for("update");
        if (!latest || !["publishing", "preparing"].includes(latest.status))
          return;
        const status =
          latest.status === "preparing"
            ? "failed"
            : remote
              ? "published"
              : "unknown";
        await tx
          .update(releases)
          .set({
            status,
            remote: remote ?? null,
            reason:
              status === "published"
                ? null
                : status === "failed"
                  ? "Media preparation failed. Check account access and choose another slot."
                  : "Delivery uncertain. Check Instagram before posting again.",
          })
          .where(one(r.id));
      }),
  };
}
export async function processJob({ actor_id, workspace, job: id }: Job) {
  const c = config();
  if (!enabled() || !c) throw Error("Publishing disabled");
  const store = queue(actor_id, workspace),
    claim = await store.claim(id);
  if (!claim) return;
  const { job, p, a } = claim;
  let remote: string | undefined;
  try {
    const urls = (p.kind === "reel" ? [""] : p.data.lines).map(
      (_, index) =>
        process.env.APP_URL +
        "/api/publish/media/" +
        signMedia(
          {
            id,
            workspace,
            actor: actor_id,
            lease: job.lease!,
            expires: Date.now() + (p.kind === "reel" ? 720000 : 600000),
            index,
          },
          process.env.MEDIA_SIGNING_KEY!,
        ),
    );
    remote = await publishCarousel({
      version: c.version,
      account: a.account,
      token: openToken(a.sealed, c.key, workspace + ":" + a.account),
      caption: p.data.caption,
      urls,
      reel: p.kind === "reel",
      active: () => store.active(job),
      beforePublish: () => store.active(job, true),
    });
  } catch (failure) {
    reportFailure("publishing.delivery", failure);
    /* Do not include provider payloads, media URLs or access tokens in logs. */
  }
  await store.finish(job, remote);
}
