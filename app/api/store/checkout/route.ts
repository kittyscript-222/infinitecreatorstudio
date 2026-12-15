import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { reserve } from "@/lib/db/limits";
import { cookies } from "next/headers";
import { affiliate } from "@/lib/commerce/partners";
import { canSell, checkout } from "@/lib/commerce/payments";
export async function POST(req: Request) {
  return track("api.store.checkout.POST", async () => {
    if (!canSell()) return new Response("Checkout disabled", { status: 503 });
    if (
      req.headers.get("origin") !== process.env.APP_URL ||
      req.headers.get("content-type") !== "application/x-www-form-urlencoded" ||
      Number(req.headers.get("content-length") || Infinity) > 512
    )
      return new Response(null, { status: 400 });
    const form = await req.formData();
    const handle = String(form.get("handle"));
    if (!/^[a-z0-9][a-z0-9-]{2,39}$/.test(handle))
      return new Response(null, { status: 400 });
    if (!(await reserve("checkout", handle)))
      return new Response(null, {
        status: 429,
        headers: { "Retry-After": "60" },
      });
    const url = await checkout(
      handle,
      String(form.get("file")),
      undefined,
      await affiliate((await cookies()).get("partner")?.value),
      form.get("origin"),
    ).catch((failure: unknown) => {
      reportFailure("store.checkout", failure);
      return null;
    });
    return url
      ? Response.redirect(url, 303)
      : new Response(
          "This item is unavailable. Return to the store and refresh.",
          { status: 409 },
        );
  });
}
