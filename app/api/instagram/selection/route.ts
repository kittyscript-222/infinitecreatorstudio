import { currentAccount, remember } from "@/lib/account";
import { manualHandle } from "@/lib/account-choice";
import { context } from "@/lib/context";
import { readLimited } from "@/lib/body";

export async function POST(req: Request) {
  const origin = process.env.APP_URL;
  // A native POST under Referrer-Policy: no-referrer sends Origin: null.
  // Require positive same-origin browser metadata in that case.
  const source = req.headers.get("origin");
  const localForm =
    source === "null" &&
    req.headers.get("sec-fetch-site") === "same-origin" &&
    req.headers.get("sec-fetch-mode") === "navigate";
  if (
    !origin ||
    req.headers.get("host") !== new URL(origin).host ||
    (source !== origin && !localForm) ||
    req.headers.get("content-type")?.split(";")[0] !==
      "application/x-www-form-urlencoded"
  )
    return new Response(null, { status: 403 });
  const bytes = await readLimited(req, 2048);
  if (!bytes) return new Response(null, { status: 400 });
  const form = new URLSearchParams(bytes.toString());
  const c = await context();
  if (c.role === "member" || c.id !== form.get("workspace"))
    return new Response(null, { status: 403 });
  const { options, active, handles } = await currentAccount();
  const settings = "/settings/instagram";
  const back = (path: string) => Response.redirect(origin + path, 303);
  if (form.has("account")) {
    const chosen = form.get("account")!;
    if (chosen && !options.some((a) => a.id === chosen)) return back(settings);
    await remember(c.userId, c.id, chosen);
    const path = form.get("page") ?? "";
    return back(
      ["/agents", "/pipeline", "/performance", settings].includes(path)
        ? path
        : settings,
    );
  }
  const handle = manualHandle(form.get("handle") ?? "");
  if (!handle) return back(settings + "?status=invalid_handle");
  const others = handles.filter((h) => h !== handle);
  if (form.get("remove") === "yes") {
    await remember(
      c.userId,
      c.id,
      active?.id === "manual:" + handle ? "" : (active?.id ?? ""),
      others,
    );
  } else {
    if (others.length >= 12) return back(settings + "?status=limit");
    await remember(c.userId, c.id, "manual:" + handle, [handle, ...others]);
  }
  return back(settings);
}
