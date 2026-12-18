import { quality } from "@/lib/db/quality";
import { customerProfiles } from "@/lib/db/customers";
import { choices } from "@/lib/customers";
import { currentAccount } from "@/lib/account";
import { configured } from "@/lib/ai/provider";
import { sceneKey } from "@/lib/scene-config";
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
  const [policy, versions, people, images, recent] = await Promise.all([
    quality(s.userId, s.id, item.data.brandId).read(),
    db.versions(id),
    customerProfiles(s.userId, s.id).list(),
    library(s.userId, s.id).list(),
    db.list(kind, 25, item.data.brandId),
  ]);
  return (
    <Shell active={paths[kind]}>
      <Editor
        previous={recent
          .filter(
            (r) =>
              r.id !== id &&
              r.data.brandId === item.data.brandId &&
              r.data.avatarId === item.data.avatarId,
          )
          .map((r) => r.data.lines[0])}
        rules={policy.rules}
        customers={choices(people)}
        ai={configured()}
        account={(await currentAccount()).active?.id}
        manager={s.role !== "member"}
        key={s.id + id}
        id={s.id}
        userId={s.userId}
        cloudScenes={s.role !== "member" && !!sceneKey()}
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
