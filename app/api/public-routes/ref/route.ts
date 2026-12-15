import { track } from "@/lib/trace";
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { sql } from "drizzle-orm";
import { db, digest } from "@/lib/db/scoped";
import { codeSchema } from "@/lib/commerce/partners";
import { z } from "zod";
export async function POST(req: Request) {
  return track("api.public-routes.ref.POST", async () => {
    const base = process.env.APP_URL!;
    if (
      req.headers.get("origin") !== base ||
      Number(req.headers.get("content-length") || Infinity) > 200 ||
      req.headers.get("content-type") !== "application/x-www-form-urlencoded"
    )
      return new Response(null, { status: 400 });
    const response = NextResponse.redirect(base + "/", { status: 303 });
    const code = codeSchema.safeParse((await req.formData()).get("aff"));
    if (!code.success) {
      response.cookies.delete("partner");
      response.cookies.delete("visitor");
      return response;
    }
    const old = (await cookies()).get("visitor")?.value;
    const visitor = z.uuid().safeParse(old).success ? old! : randomUUID();
    const [row] = (
      await db.execute<{ id: string | null }>(
        sql`select track_partner(${code.data},${digest(visitor)}) as id`,
      )
    ).rows;
    const options = {
      httpOnly: true,
      secure: base.startsWith("https:"),
      sameSite: "lax" as const,
      maxAge: 30 * 86400,
      path: "/",
    };
    if (row.id) {
      response.cookies.set("partner", row.id, options);
      response.cookies.set("visitor", visitor, options);
    }
    return response;
  });
}
