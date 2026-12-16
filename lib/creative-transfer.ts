import { lint } from "./ai/lint";
export function openingIssue(text: string) {
  const line = text.trim();
  if (
    line.length < 2 ||
    line.length > 240 ||
    /[\r\n\u0000]/.test(line) ||
    line.split(/\s+/).length > 11
  )
    return "Use one opening line of up to 11 words and 240 characters.";
  return lint(line);
}
export function keepOpening<T extends { lines: string[]; caption: string }>(
  draft: T,
  opening?: string,
): T {
  if (!opening || draft.lines[0] === opening) return draft;
  const [first, ...rest] = draft.lines;
  const tail = draft.caption.slice(first.length);
  return {
    ...draft,
    lines: [opening, ...rest],
    caption:
      draft.caption.startsWith(first) && (!tail || /^\s/.test(tail))
        ? opening + tail
        : draft.caption,
  };
}
type Target = {
  workspace: string;
  user: string;
  brand?: string;
  kind: string;
  post?: string;
};
function scope(t: Target) {
  return JSON.stringify([
    t.workspace,
    t.user,
    t.brand ?? "",
    t.kind,
    t.post ?? "",
  ]);
}
const slot = "ics:opening";
export function sendOpening(
  storage: Pick<Storage, "setItem" | "getItem" | "removeItem">,
  target: Target,
  line: string,
) {
  const nonce = crypto.randomUUID();
  storage.setItem(
    slot,
    JSON.stringify({
      nonce,
      scope: scope(target),
      line: line.trim(),
      time: Date.now(),
    }),
  );
  return nonce;
}
export function takeOpening(
  storage: Pick<Storage, "setItem" | "getItem" | "removeItem">,
  target: Target,
  nonce: string,
) {
  const value = JSON.parse(storage.getItem(slot) ?? "null");
  if (value?.nonce !== nonce) return;
  storage.removeItem(slot);
  const age = Date.now() - value.time;
  if (
    value.scope === scope(target) &&
    age >= 0 &&
    age < 900000 &&
    typeof value.line === "string" &&
    !openingIssue(value.line)
  )
    return value.line as string;
}
