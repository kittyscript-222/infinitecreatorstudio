// Files never enter the URL, a server action or persistent browser storage.
let batch: { scope: string; files: File[]; brief: string } | undefined;
export function queueFootage(scope: string, files: File[], brief: string) {
  const current = (batch = { scope, files, brief });
  window.setTimeout(() => {
    if (batch === current) batch = undefined;
  }, 60000);
  window.dispatchEvent(new Event("studio-footage"));
}
export function takeFootage(scope: string) {
  if (batch?.scope !== scope) return;
  const value = batch;
  batch = undefined;
  return value;
}
