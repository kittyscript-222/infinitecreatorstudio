// Same-tab transfer only. Never put speech in the URL or device storage.
let pending: { scope: string; text: string; expires: number } | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
export function queueRecording(scope: string, text: string) {
  clearTimeout(timer);
  pending = { scope, text, expires: Date.now() + 60000 };
  timer = setTimeout(() => {
    pending = undefined;
  }, 60000);
}
export function takeRecording(scope: string) {
  const value = pending;
  clearTimeout(timer);
  pending = undefined;
  if (value?.scope === scope && Date.now() < value.expires) return value.text;
}
