import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { loginOptions } from "@/lib/auth/access";
import { mayLogin } from "@/lib/auth/adapter";
import { sendPasswordLink } from "@/lib/auth/email";
import { passwordSession, sessionName, setPassword } from "@/lib/auth/password";
import { readLimited } from "@/lib/body";
import { reserve } from "@/lib/db/limits";
import { reportFailure } from "@/lib/failures";
import { track } from "@/lib/trace";

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._-]{2,31}$/);
const payload = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("login"),
    identifier: z.union([email, username]),
    password: z.string().min(1).max(256),
  }),
  z.object({
    mode: z.literal("request"),
    email,
    tool: z.literal("dan").optional(),
  }),
  z.object({
    mode: z.literal("setup"),
    email,
    username,
    password: z
      .string()
      .max(256)
      .refine(
        (value) => Array.from(value.normalize("NFC").trim()).length >= 15,
      ),
    token: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
  }),
]);

function reply(status: number) {
  return new NextResponse(null, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(req: NextRequest) {
  return track("api.auth.password.POST", async () => {
    const base = new URL(process.env.APP_URL!);
    const host = req.headers.get("host");
    const admin = host === process.env.ADMIN_HOST;
    const origin = base.protocol + "//" + host;
    if (
      !host ||
      (!admin && host !== base.host) ||
      req.headers.get("origin") !== origin ||
      req.headers.get("content-type") !== "application/json"
    )
      return reply(403);
    const raw = await readLimited(req, 4096);
    if (!raw) return reply(400);
    let body: unknown;
    try {
      body = JSON.parse(raw.toString("utf8"));
    } catch {
      return reply(400);
    }
    const parsed = payload.safeParse(body);
    if (!parsed.success) return reply(400);
    const data = parsed.data;
    const options = loginOptions();
    const secure = base.protocol === "https:";
    const cookie = sessionName(secure);
    try {
      const client = req.headers
        .get("x-vercel-forwarded-for")
        ?.split(",")[0]
        .trim();
      if (
        !(await reserve("passwordTotal", host)) ||
        (client && !(await reserve("passwordClient", host + "|" + client)))
      )
        return reply(429);
      if (data.mode === "request") {
        if (!options.email) return reply(403);
        if (await mayLogin(data.email, admin, true))
          await sendPasswordLink(
            origin,
            data.email,
            options.local,
            !admin && data.tool === "dan",
          );
        // Don't disclose invitation status, suspension or admin privileges.
        return reply(202);
      }
      if (data.mode === "login") {
        if (!(await reserve("password", host + "|" + data.identifier)))
          return reply(429);
        const session = await passwordSession(
          host,
          data.identifier,
          data.password,
        );
        if (!session) return reply(401);
        const response = reply(204);
        response.cookies.set(cookie, session.token, {
          expires: session.expires,
          secure,
          httpOnly: true,
          sameSite: "lax",
          path: "/",
        });
        return response;
      }
      const proof =
        options.email && data.token
          ? { token: data.token }
          : !options.email && options.google
            ? { googleSession: req.cookies.get(cookie)?.value ?? "" }
            : null;
      if (!proof) return reply(403);
      if (!(await reserve("password", "setup|" + host + "|" + data.email)))
        return reply(429);
      const saved = await setPassword(
        host,
        data.email,
        data.username,
        data.password,
        proof,
      );
      return reply(saved ? 204 : 401);
    } catch (error) {
      const cause = error instanceof Error ? error.cause : undefined;
      if (
        data.mode === "setup" &&
        cause &&
        typeof cause === "object" &&
        "constraint" in cause &&
        cause.constraint === "login_credentials_username_key"
      )
        return reply(409);
      reportFailure("auth.login", error);
      return reply(503);
    }
  });
}
