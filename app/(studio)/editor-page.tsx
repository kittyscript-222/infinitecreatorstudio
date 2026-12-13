import { context } from "@/lib/context";
import { content } from "@/lib/db/content";
import { library } from "@/lib/db/images";
import { paths } from "@/lib/ai/model";
import Shell from "@/app/shell";
import { notFound } from "next/navigation";
import { z } from "zod";
import Editor from "./editor";
export default async function EditPage({
  id,
  kind,
}: {
  id: string;
  kind: "carousel" | "reel";
}) {
  const s = await context(),
    db = content(s.userId, s.id);
  if (!z.uuid().safeParse(id).success) notFound();
  const item = await db.item(id);
  if (!item || item.kind !== kind) notFound();
  const [versions, images] = await Promise.all([
    db.versions(id),
    library(s.userId, s.id).list(),
  ]);
  return (
    <Shell active={paths[kind]}>
      <Editor
        key={s.id + id}
        id={s.id}
        userId={s.userId}
        cloudScenes={
          s.role !== "member" &&
          process.env.REEL_SCENE_MATCHING === "true" &&
          !!process.env.OPENAI_API_KEY
        }
        transcription={
          s.role !== "member" &&
          process.env.REEL_TRANSCRIPTION === "true" &&
          !!process.env.OPENAI_API_KEY
        }
        item={item}
        revisions={versions.map(({ version, data }) => ({ version, data }))}
        images={images}
      />
    </Shell>
  );
}
