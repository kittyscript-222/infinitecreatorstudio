import { context } from "@/lib/context";
import { editorial } from "@/lib/db/editorial";
import { z } from "zod";
import { notFound } from "next/navigation";
import { beats } from "@/lib/ai/model";
import Reader from "./reader";
export default async function Teleprompter({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const s = await context();
  const row = await editorial(s.userId, s.id).detail(id, undefined);
  if (!row || row.piece.kind !== "reel" || row.piece.archived) notFound();
  const d = row.piece.data;
  return (
    <Reader
      help={{ workspace: s.id, userId: s.userId, member: s.role === "member" }}
      id={id}
      segments={beats(d)}
      duration={d.duration}
    />
  );
}
