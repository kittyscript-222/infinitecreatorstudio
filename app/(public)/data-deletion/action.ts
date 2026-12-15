"use server";
import { track } from "@/lib/trace";

import { reportFailure } from "@/lib/failures";
import { headers } from "next/headers";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { reserve } from "@/lib/db/limits";
import { db } from "@/lib/db/scoped";

export async function requestPrivacy(_: string, data: FormData) {
  return track("action.data-deletion.action.requestPrivacy", async () => {
    const h = await headers();
    if (h.get("origin") !== process.env.APP_URL)
      return "Reload this page and try again.";
    const email = z
      .string()
      .trim()
      .toLowerCase()
      .max(254)
      .email()
      .safeParse(data.get("email"));
    const purpose = z
      .enum(["access", "correct", "delete", "waitlist", "question"])
      .safeParse(data.get("purpose"));
    if (!email.success || !purpose.success)
      return "Enter a valid email and choose a request.";
    const source = h.get("x-vercel-forwarded-for")?.split(",")[0] || email.data;
    try {
      if (
        !(await reserve("privacyTotal", "all")) ||
        !(await reserve("privacy", source))
      )
        return "Please wait a few minutes before trying again.";
      await db.execute(
        sql`select public.submit_studio_privacy_request(${email.data},${purpose.data})`,
      );
      return "Request received for manual review. We’ll need to verify your identity before releasing or changing any data.";
    } catch (failure) {
      reportFailure("privacy.request", failure);
      return "Your request could not be saved. Please try again shortly.";
    }
  });
}
