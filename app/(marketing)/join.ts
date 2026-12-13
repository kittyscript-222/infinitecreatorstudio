"use server";
import { headers } from "next/headers";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { reserve } from "@/lib/db/limits";
import { db } from "@/lib/db/scoped";

export async function join(_: string, data: FormData) {
  const email = z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .email()
    .safeParse(data.get("email"));
  const phone = z
    .string()
    .trim()
    .max(30)
    .regex(/^[+0-9() .-]*$/)
    .refine((v) => !v || v.replace(/\D/g, "").length >= 7)
    .safeParse(data.get("phone") ?? "");
  if (!email.success || !phone.success)
    return "Enter a valid email and check the optional phone number.";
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
      sql`select public.join_studio_waitlist(${email.data},${phone.data || null})`,
    );
    return "You’re on the waitlist. We’ll use your email for early access.";
  } catch {
    return "We couldn’t save your spot. Please try again shortly.";
  }
}
