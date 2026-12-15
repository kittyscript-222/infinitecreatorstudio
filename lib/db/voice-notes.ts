import { sql } from "drizzle-orm";
import { z } from "zod";
import { cleanKeyword, isStop } from "../reply-rules";
import { validNote } from "../voice-note";
import { scopedDb } from "./scoped";

export function voiceNotes(actor: string, workspace: string) {
  const { run } = scopedDb(actor, workspace);
  return {
    list: () =>
      run(
        async (tx) =>
          (
            await tx.execute<{
              id: string;
              offer: string;
              keyword: string;
              created_at: Date;
            }>(
              sql`select id,offer,keyword,created_at from keyword_voice_notes where workspace_id=${workspace}`,
            )
          ).rows,
      ),
    read: (offer: string, id: string) =>
      run(
        async (tx) =>
          (
            await tx.execute<{ audio: Buffer }>(
              sql`select n.audio from keyword_voice_notes n join offers o on o.id=n.offer and o.workspace_id=n.workspace_id where n.workspace_id=${workspace} and n.offer=${offer} and n.id=${id} and n.keyword=o.keyword and not o.archived`,
            )
          ).rows[0]?.audio,
      ),
    save: async (
      offer: string,
      keyword: string,
      previous: string | null,
      audio: Buffer | null,
    ) => {
      if (
        !z.uuid().safeParse(offer).success ||
        (previous !== null && !z.uuid().safeParse(previous).success) ||
        typeof keyword !== "string" ||
        (audio &&
          (!validNote(audio) || !cleanKeyword(keyword) || isStop(keyword)))
      )
        return false;
      return run(async (tx, role) => {
        if (role === "member") return false;
        const product = await tx.execute(
          sql`select id from offers where workspace_id=${workspace} and id=${offer} and keyword=${keyword} and not archived for update`,
        );
        if (!product.rowCount) return false;
        const current = (
          await tx.execute<{ id: string }>(
            sql`select id from keyword_voice_notes where workspace_id=${workspace} and offer=${offer}`,
          )
        ).rows[0];
        if ((current?.id ?? null) !== previous) return false;
        if (current)
          await tx.execute(
            sql`delete from keyword_voice_notes where workspace_id=${workspace} and id=${current.id}`,
          );
        if (audio)
          await tx.execute(
            sql`insert into keyword_voice_notes(workspace_id,offer,keyword,audio) values(${workspace},${offer},${keyword},${audio})`,
          );
        return true;
      });
    },
  };
}
