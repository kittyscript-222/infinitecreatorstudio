"use server";
import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { feedback, support } from "@/lib/db/feedback";
import { context } from "@/lib/context";
import { z } from "zod";
import { headers } from "next/headers";
import { requireSession } from "@/lib/auth";
import { submission, states, stages, type Feed } from "@/lib/feedback";
import { UserError, feedback as message } from "@/lib/user-error";
import { reserve } from "@/lib/db/limits";
import { deliveryReady } from "@/lib/commerce/mail";
import sharp from "sharp";

async function media(file: FormDataEntryValue | null) {
  if (!file) return;
  if (typeof file === "string" || !file.size || file.size > 600000)
    throw new UserError("Choose a file up to 600 KB.");
  const data = Buffer.from(await file.arrayBuffer());
  if (
    (file.type === "video/webm" &&
      data.length >= 4 &&
      data.readUInt32BE(0) === 0x1a45dfa3) ||
    (file.type === "video/mp4" && data.toString("ascii", 4, 8) === "ftyp")
  )
    return { data, mime: file.type };
  try {
    const image = sharp(data, { limitInputPixels: 16000000 });
    if (!["png", "jpeg", "webp"].includes((await image.metadata()).format))
      throw Error();
    return {
      data: await image
        .rotate()
        .resize({ width: 1440, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer(),
      mime: "image/webp",
    };
  } catch {
    throw new UserError("Choose a PNG, JPEG, WebP, MP4 or WebM file.");
  }
}
export async function customerFeedback(
  form: FormData,
): Promise<{ error?: string; feed?: Feed }> {
  return track("action.feedback.customer", async () => {
    const s = await context();
    try {
      const input = z
        .discriminatedUnion("op", [
          z.object({
            op: z.literal("read"),
            page: z.number().int().min(0).max(10000),
          }),
          z.object({ op: z.literal("vote"), id: z.uuid(), yes: z.boolean() }),
          z.object({ op: z.literal("remove"), id: z.uuid() }),
          z.object({ op: z.literal("submit"), value: submission }),
        ])
        .parse(JSON.parse(String(form.get("payload"))));
      if (s.userId !== form.get("user") || s.id !== form.get("workspace"))
        throw new UserError("Your studio changed. Reload to continue.");
      const store = feedback(s.userId, s.id);
      if (
        input.op !== "read" &&
        !(await reserve(
          input.op === "submit" ? "feedback" : "feedbackVote",
          s.userId,
        ))
      )
        throw new UserError("Please wait a few minutes and try again.");
      if (input.op === "vote") await store.vote(input.id, input.yes);
      if (input.op === "remove") await store.remove(input.id);
      if (input.op === "submit") {
        const attachment = await media(form.get("file"));
        if (attachment && attachment.data.length > 600000)
          throw new UserError("Try a smaller screenshot.");
        await store.submit(input.value, attachment);
      }
      return { feed: await store.read(input.op === "read" ? input.page : 0) };
    } catch (e) {
      reportFailure("feedback.submit", e);
      return {
        error: message(
          e,
          "Couldn’t confirm the change. Check My requests before retrying.",
        ),
      };
    }
  });
}
export async function ownerFeedback(form: FormData): Promise<{
  error?: string;
  notice?: string;
  file?: { data: string; mime: string };
  summary?: string;
}> {
  return track("action.feedback.owner", async () => {
    const user = await requireSession();
    const host = (await headers()).get("host") ?? "";
    try {
      const owner = support(user.id, host);
      const op = form.get("op");
      if (op === "summary") {
        if (
          !process.env.ANTHROPIC_API_KEY ||
          !process.env.ANTHROPIC_MODEL ||
          !(await reserve("scene", user.id))
        )
          throw new UserError(
            "Claude is unavailable or the hourly limit was reached.",
          );
        const { metrics, themes } = await owner.queue(0);
        const response = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(20000),
          headers: {
            "x-api-key": process.env.ANTHROPIC_API_KEY,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: process.env.ANTHROPIC_MODEL,
            max_tokens: 400,
            messages: [
              {
                role: "user",
                content:
                  "Summarize these product feedback counts in three short plain text bullets. Identify the biggest issues and suggest one next step. Mention sparse evidence. Do not infer causes. " +
                  JSON.stringify({ metrics, themes }),
              },
            ],
          }),
        });
        if (!response.ok) throw Error("Summary failed");
        return {
          summary: z
            .string()
            .min(1)
            .parse((await response.json()).content[0].text),
        };
      }
      if (op === "publish") {
        await owner.publish(
          z.string().trim().min(3).max(120).parse(form.get("title")),
          z.string().trim().max(800).parse(form.get("detail")),
          z.enum(stages).parse(form.get("stage")),
          form.get("id") ? z.uuid().parse(form.get("id")) : undefined,
        );
        return { notice: "Board updated." };
      }
      const id = z.uuid().parse(form.get("id"));
      if (op === "unpublish") {
        await owner.unpublish(id);
        return { notice: "Removed from the board." };
      }
      if (op === "file") {
        const row = await owner.attachment(id);
        if (!row) throw new UserError("Attachment unavailable.");
        return { file: { mime: row.mime, data: row.data.toString("base64") } };
      }
      if (op !== "change") throw Error();
      const state = z.enum(states).parse(form.get("state")),
        revision = z.coerce
          .number()
          .int()
          .positive()
          .parse(form.get("revision"));
      const { email } = await owner.change({
        id,
        revision,
        state,
        severity: z.coerce
          .number()
          .int()
          .min(0)
          .max(3)
          .parse(form.get("severity")),
        reply: z.string().trim().max(800).parse(form.get("reply")),
      });
      if (email && form.get("email") === "on") {
        try {
          if (!deliveryReady()) throw Error();
          const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(10000),
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + process.env.RESEND_API_KEY!,
              "Idempotency-Key": "feedback-" + id + "-" + revision,
            },
            body: JSON.stringify({
              from: process.env.EMAIL_FROM,
              to: [email],
              subject: "Your Studio request has an update",
              text:
                "Request " +
                id.slice(0, 8) +
                " is now " +
                state +
                ". Open Help → My requests in your studio to read the update. " +
                process.env.APP_URL +
                "/overview",
            }),
          });
          if (!response.ok) throw Error();
          return {
            notice: "Update saved and notification accepted by Resend.",
          };
        } catch (e) {
          reportFailure("feedback.notify", e);
          return {
            notice: "Update saved. Email delivery couldn’t be confirmed.",
          };
        }
      }
      return { notice: "Update saved in My requests." };
    } catch (e) {
      reportFailure("feedback.owner", e);
      return {
        error: message(
          e,
          "Couldn’t complete this action. Check the details and try again.",
        ),
      };
    }
  });
}
