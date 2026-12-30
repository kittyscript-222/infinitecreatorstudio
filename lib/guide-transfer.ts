import { z } from "zod";
const transfer = z.object({
  workspaceId: z.uuid(),
  userId: z.uuid(),
  account: z.string().nullable(),
  kind: z.enum(["carousel", "reel"]),
  topic: z.string().trim().min(2).max(1800),
  intent: z.enum(["Grow", "Brand"]),
  avatarId: z.uuid().optional(),
  expires: z.number(),
});
type Scope = { workspaceId: string; userId: string; account: string | null };
const entry = "ics:guide:brief";
export function stageGuide(
  storage: Storage,
  scope: Scope,
  kind: "carousel" | "reel",
  topic: string,
  intent: "Grow" | "Brand",
  avatarId?: string,
) {
  const data = transfer.parse({
    workspaceId: scope.workspaceId,
    userId: scope.userId,
    account: scope.account,
    kind,
    topic,
    intent,
    avatarId,
    expires: Date.now() + 300000,
  });
  storage.setItem(entry, JSON.stringify(data));
}
export function takeGuide(storage: Storage, scope: Scope, kind: string) {
  const raw = storage.getItem(entry);
  if (!raw) return;
  storage.removeItem(entry);
  const parsed = transfer.safeParse(JSON.parse(raw));
  if (!parsed.success) return;
  const data = parsed.data;
  if (
    data.workspaceId !== scope.workspaceId ||
    data.userId !== scope.userId ||
    data.account !== scope.account ||
    data.kind !== kind ||
    data.expires <= Date.now()
  )
    return;
  return {
    topic: data.topic,
    intent: data.intent,
    ...(data.avatarId ? { avatarId: data.avatarId } : {}),
  };
}
