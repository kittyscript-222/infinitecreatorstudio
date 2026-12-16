import { workspaceLimits } from "@/lib/db/tier";
import { track } from "@/lib/trace";
import { studioForm } from "@/lib/studio-form";
import { currentAccount, remember } from "@/lib/account";
import { manualHandle } from "@/lib/account-choice";
import { context } from "@/lib/context";
import { readLimited } from "@/lib/body";

export async function POST(req: Request) {
  return track("api.instagram.selection.POST", async () => {
    const origin = process.env.APP_URL;
    if (!origin || !studioForm(req, origin))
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
      if (chosen && !options.some((a) => a.id === chosen))
        return back(settings);
      await remember(c.userId, c.id, chosen);
      const path = form.get("page") ?? "";
      return back(
        [
          "/agents",
          "/pipeline",
          "/director",
          "/performance",
          "/week",
          settings,
        ].includes(path)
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
      if (
        !handles.includes(handle) &&
        options.length >= (await workspaceLimits(c.userId, c.id)).brands
      )
        return back(settings + "?status=limit");
      await remember(c.userId, c.id, "manual:" + handle, [handle, ...others]);
    }
    return back(settings);
  });
}
