import { z } from "zod";

// Sender ownership is provisioned by the operator, never from storefront form data.
const identity = z.strictObject({
  from: z.email().max(254),
  replyTo: z.email().max(254).optional(),
  address: z.string().trim().min(1).max(300),
});
const identities = z.record(z.uuid(), identity);
export function senderFor(
  workspace: string,
  env: Record<string, string | undefined> = process.env,
) {
  try {
    const map = identities.parse(
      JSON.parse(env.WORKSPACE_EMAIL_SENDERS || "{}"),
    );
    return (
      map[workspace] ?? {
        from: env.EMAIL_FROM,
        address: env.MAILING_ADDRESS?.trim(),
        replyTo: undefined,
      }
    );
  } catch {
    // A broken override must never silently revert a client to the platform identity.
    return null;
  }
}
