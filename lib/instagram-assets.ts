import { z } from "zod";

// Stored inside the authenticated, workspace-bound ciphertext. Existing
// direct Instagram connections remain unprefixed.
export function graphAccess(value: string) {
  const match = /^fb:(\d{1,40}):(.+)$/.exec(value);
  return match
    ? {
        origin: "https://graph.facebook.com",
        account: match[1],
        token: match[2],
      }
    : { origin: "https://graph.instagram.com", account: "me", token: value };
}

const id = z.string().regex(/^\d{1,40}$/);
const username = z.string().trim().min(1).max(80);
const asset = z.object({ id, username });
const profile = z.object({
  user_id: id,
  username,
  account_type: z.string().optional(),
});
const page = z.object({ instagram_business_account: asset.nullish() });
const collection = z.object({
  data: z.array(z.unknown()).max(100),
  paging: z.object({ next: z.string().optional() }).optional(),
});
export class ProfileLookupError extends Error {
  constructor(readonly diagnostic: string) {
    super("profile");
  }
}

export async function resolveInstagram(
  c: {
    version: string;
    loginConfig?: string;
    client_id: string;
    secret: string;
  },
  token: string,
  send: typeof fetch,
) {
  const errors: number[] = [];
  const deadline = AbortSignal.timeout(15000);
  const fb = "https://graph.facebook.com/" + c.version + "/";
  const ig = "https://graph.instagram.com/" + c.version + "/";
  async function request(url: string, inspect = false) {
    try {
      const response = await send(url, {
        method: inspect ? "POST" : "GET",
        headers: {
          Authorization:
            "Bearer " + (inspect ? c.client_id + "|" + c.secret : token),
        },
        ...(inspect
          ? { body: new URLSearchParams({ method: "GET", input_token: token }) }
          : {}),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.any([deadline, AbortSignal.timeout(5000)]),
      });
      const data = await response.json();
      if (response.ok) {
        errors.push(0);
        return data as unknown;
      }
      const code = data?.error?.code;
      errors.push(
        Number.isSafeInteger(code) && code > 0 && code < 1e9
          ? code
          : response.status,
      );
    } catch {
      errors.push(999);
    }
    return null;
  }
  const direct = profile.safeParse(
    await request(ig + "me?fields=user_id,username,account_type"),
  );
  if (direct.success) {
    const { account_type, user_id, username } = direct.data;
    if (
      account_type &&
      !["BUSINESS", "MEDIA_CREATOR", "CREATOR"].includes(account_type)
    )
      throw Error("personal");
    if (account_type || c.loginConfig)
      return { account: user_id, handle: username, token };
  }
  if (!c.loginConfig) throw Error("profile");
  // Some Instagram API versions omit or reject account_type.
  const minimal = profile.safeParse(
    await request(ig + "me?fields=user_id,username"),
  );
  if (minimal.success)
    return {
      account: minimal.data.user_id,
      handle: minimal.data.username,
      token,
    };
  const linked = (item: z.infer<typeof asset>) => ({
    account: item.id,
    handle: item.username,
    token: "fb:" + item.id + ":" + token,
  });
  // Check the app-bound grant for an explicitly selected Instagram asset.
  // Keep both the user and app tokens out of URL parameters.
  const inspected = z
    .object({
      data: z.object({
        app_id: id,
        is_valid: z.boolean(),
        granular_scopes: z
          .array(
            z.object({ scope: z.string(), target_ids: z.array(id).optional() }),
          )
          .default([]),
      }),
    })
    .safeParse(await request(fb + "debug_token", true));
  if (inspected.success) {
    const info = inspected.data.data;
    if (!info.is_valid || info.app_id !== c.client_id)
      throw Error("invalid_grant");
    const ids = [
      ...new Set(
        info.granular_scopes
          .filter((s) =>
            ["instagram_basic", "instagram_business_basic"].includes(s.scope),
          )
          .flatMap((s) => s.target_ids ?? []),
      ),
    ];
    if (ids.length > 1) throw Error("multiple");
    if (ids.length === 1) {
      const selected = asset.safeParse(
        await request(fb + ids[0] + "?fields=id,username"),
      );
      if (selected.success && selected.data.id === ids[0])
        return linked(selected.data);
      throw new ProfileLookupError(errors.join("-"));
    }
  }
  // A business system user can have an assigned Instagram account without a linked Page.
  for (const [index, path] of [
    "me/assigned_instagram_accounts?fields=id,username&limit=100",
    "me/accounts?fields=instagram_business_account{id,username}&limit=100",
    "me/instagram_accounts?fields=id,username&limit=100",
  ].entries()) {
    const list = collection.safeParse(await request(fb + path));
    if (!list.success) continue;
    if (list.data.paging?.next) throw Error("multiple");
    const items: z.infer<typeof asset>[] = [];
    for (const row of list.data.data) {
      const parsed =
        index === 1
          ? page.transform((p) => p.instagram_business_account).safeParse(row)
          : asset.safeParse(row);
      if (!parsed.success) throw new ProfileLookupError(errors.join("-"));
      if (parsed.data) items.push(parsed.data);
    }
    const unique = new Map(items.map((item) => [item.id, item]));
    if (unique.size > 1) throw Error("multiple");
    if (items.length) return linked(items[0]);
  }
  throw new ProfileLookupError(errors.join("-"));
}
