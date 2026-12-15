"use server";
import { track } from "@/lib/trace";

import { reportFailure } from "@/lib/failures";
import { headers } from "next/headers";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { reserve } from "@/lib/db/limits";
import { db } from "@/lib/db/scoped";

export async function join(_: string, data: FormData) {
  return track("action.join.join", async () => {
    const email = z
      .string()
      .trim()
      .toLowerCase()
      .max(254)
      .email()
      .safeParse(data.get("email"));
    if (!email.success) return "Enter a valid email address.";
    const h = await headers();
    if (h.get("origin") !== process.env.APP_URL)
      return "Reload this page to join.";
    const source = h.get("x-vercel-forwarded-for")?.split(",")[0] || email.data;
    try {
      if (
        !(await reserve("waitlistTotal", "all")) ||
        !(await reserve("waitlist", source))
      )
        return "Please wait a few minutes before trying again.";
      await db.execute(
        sql`select public.join_studio_waitlist(${email.data},null)`,
      );
      return "You’re on the waitlist. We’ll use your email for early access.";
    } catch (failure) {
      reportFailure("waitlist.join", failure);
      return "We couldn’t save your spot. Please try again shortly.";
    }
  });
}
