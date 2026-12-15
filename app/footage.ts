// Files never enter the URL, a server action or persistent browser storage.
export type IncomingClips = {
  action: "review" | "arrange";
  files: File[];
  brief: string;
};
type Request = IncomingClips | { action: "restore" };
let pending: { scope: string; request: Request; timeout: number } | undefined;

export function footageError(files: File[]) {
  if (
    !files.length ||
    files.length > 10 ||
    files.some((f) => !f.type.startsWith("video/"))
  )
    return "Choose up to ten video files.";
  if (files.some((f) => !f.size))
    return "One of these clips is empty. Choose a different file.";
  return "";
}

export function queueFootage(scope: string, request: Request) {
  if (pending) window.clearTimeout(pending.timeout);
  const timeout = window.setTimeout(() => {
    pending = undefined;
  }, 60000);
  pending = { scope, request, timeout };
  window.dispatchEvent(new Event("studio-footage"));
}
export function takeFootage(scope: string) {
  if (!pending) return;
  const value = pending;
  window.clearTimeout(value.timeout);
  pending = undefined;
  if (value.scope === scope) return value.request;
}
