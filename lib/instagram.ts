import { graphAccess, resolveInstagram } from "./instagram-assets";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
export function config() {
  const {
    META_APP_ID: client_id,
    META_LOGIN_CONFIG_ID: loginConfig,
    META_APP_SECRET: secret,
    META_GRAPH_VERSION: version,
    INSTAGRAM_REDIRECT_URI: redirect_uri,
    TOKEN_ENCRYPTION_KEY: key,
    APP_URL: url,
  } = process.env;
  if (
    !client_id ||
    (loginConfig &&
      (!/^\d{1,32}$/.test(loginConfig) || !/^\d{1,32}$/.test(client_id))) ||
    !secret?.trim() ||
    !version ||
    !/^v\d+\.0$/.test(version) ||
    !url?.startsWith("https://") ||
    redirect_uri !== url + "/api/instagram/callback" ||
    !key ||
    Buffer.from(key, "base64").length !== 32
  )
    return null;
  return {
    client_id,
    ...(loginConfig ? { loginConfig } : {}),
    secret: secret.trim(),
    version,
    redirect_uri,
    key: Buffer.from(key, "base64"),
  };
}
type Config = NonNullable<ReturnType<typeof config>>;
export function seal(token: string, key: Buffer, scope: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(scope));
  const body = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}
export function openToken(value: string, key: Buffer, scope: string) {
  const raw = Buffer.from(value, "base64"),
    cipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  cipher.setAAD(Buffer.from(scope));
  cipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([
    cipher.update(raw.subarray(28)),
    cipher.final(),
  ]).toString("utf8");
}
export function authorize(c: Config, state: string) {
  if (c.loginConfig) {
    // Meta's Unified Login configuration owns the requested asset permissions.
    return (
      "https://www.facebook.com/dialog/oauth?" +
      new URLSearchParams({
        client_id: c.client_id,
        config_id: c.loginConfig,
        display: "popup",
        override_default_response_type: "true",
        redirect_uri: c.redirect_uri,
        response_type: "code",
        state,
        prompt: "login",
      })
    );
  }
  return (
    "https://www.instagram.com/oauth/authorize?" +
    new URLSearchParams({
      client_id: c.client_id,
      redirect_uri: c.redirect_uri,
      scope: [
        "instagram_business_basic",
        ...(process.env.INSTAGRAM_PUBLISH === "true"
          ? ["instagram_business_content_publish"]
          : []),
        ...(process.env.INSTAGRAM_INBOX === "true"
          ? [
              "instagram_business_manage_messages",
              "instagram_business_manage_comments",
            ]
          : []),
        ...(process.env.INSTAGRAM_INSIGHTS === "true"
          ? ["instagram_business_manage_insights"]
          : []),
      ].join(","),
      response_type: "code",
      state,
    })
  );
}
export class InsightError extends Error {
  constructor(
    readonly issue:
      "access" | "permissions" | "limits" | "metrics" | "temporary",
  ) {
    super("Instagram request failed");
  }
}
async function read(
  send: typeof fetch,
  url: string,
  init: RequestInit,
  classify = false,
) {
  const res = await send(url, {
    ...init,
    signal: init.signal
      ? AbortSignal.any([init.signal, AbortSignal.timeout(12000)])
      : AbortSignal.timeout(12000),
    cache: "no-store",
    redirect: "error",
  });
  if (!res.ok && classify) {
    // Never retain provider messages, URLs or request metadata.
    const code = (await res.json().catch(() => null))?.error?.code;
    if (res.status === 429 || [4, 17, 32, 613, 80002].includes(code))
      throw new InsightError("limits");
    if (res.status === 401 || [102, 190].includes(code))
      throw new InsightError("access");
    if (
      res.status === 403 ||
      code === 10 ||
      (Number.isInteger(code) && code >= 200 && code <= 299)
    )
      throw new InsightError("permissions");
    if (res.status === 400 && code === 100) throw new InsightError("metrics");
    throw new InsightError("temporary");
  }
  if (!res.ok) throw Error("Instagram request failed");
  return res.json();
}
export async function exchange(
  c: Config,
  code: string,
  send: typeof fetch = fetch,
) {
  const started = Date.now();
  const long = c.loginConfig
    ? await unifiedToken(c, code, send)
    : await instagramToken(c, code, send);
  const { deadline, ...verified } = await resolveInstagram(
    c,
    long.access_token,
    send,
    c.loginConfig && !long.expires_in ? "missing" : "normal",
  );
  const end = long.expires_in
    ? Math.min(started + long.expires_in * 1000, deadline ?? Infinity)
    : (deadline ?? started + 3600000);
  if (end <= Date.now()) throw Error("invalid_grant");
  return {
    ...verified,
    expires: new Date(end),
  };
}

// Unified Login can issue a business token without a reported lifetime.
// Bound local use and always verify the professional profile before storage.
const unifiedResponse = z.object({
  access_token: z.string().trim().min(1),
  expires_in: z.preprocess(
    (v) => (typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v),
    z.number().int().nonnegative().nullish(),
  ),
});
export class MetaGrantError extends Error {
  constructor(
    readonly status: number,
    readonly providerCode: number,
    readonly subcode: number,
  ) {
    super("exchange");
  }
}
async function unifiedToken(c: Config, code: string, send: typeof fetch) {
  const grant = async (fields: Record<string, string>) => {
    const response = await send(
      "https://graph.facebook.com/" + c.version + "/oauth/access_token",
      {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
        body: new URLSearchParams({
          client_id: c.client_id,
          client_secret: c.secret,
          ...fields,
        }),
      },
    );
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const failure = z
        .object({
          error: z.object({
            code: z.number().int().positive(),
            error_subcode: z.number().int().positive().optional(),
          }),
        })
        .safeParse(body);
      throw new MetaGrantError(
        response.status,
        failure.data?.error.code ?? 0,
        failure.data?.error.error_subcode ?? 0,
      );
    }
    const result = unifiedResponse.safeParse(body);
    if (!result.success) throw Error("token_response");
    return result.data;
  };
  try {
    const first = await grant({
      grant_type: "authorization_code",
      redirect_uri: c.redirect_uri,
      code,
    });
    let selected = first;
    if (first.expires_in && first.expires_in < 86400) {
      // The initial grant remains usable if the optional extension is unavailable.
      const extension = await grant({
        grant_type: "fb_exchange_token",
        fb_exchange_token: first.access_token,
      }).catch(() => null);
      if (extension?.expires_in && extension.expires_in > first.expires_in)
        selected = extension;
    }
    return {
      access_token: selected.access_token,
      expires_in: Math.min(selected.expires_in || 0, 90 * 86400),
    };
  } catch (error) {
    if (
      error instanceof MetaGrantError ||
      (error instanceof Error && error.message === "token_response")
    )
      throw error;
    throw Error("exchange");
  }
}
async function instagramToken(c: Config, code: string, send: typeof fetch) {
  const body = new FormData();
  for (const [k, v] of Object.entries({
    client_id: c.client_id,
    client_secret: c.secret,
    grant_type: "authorization_code",
    redirect_uri: c.redirect_uri,
    code,
  }))
    body.set(k, v);
  const short = z.object({ access_token: z.string().min(1) }).parse(
    await read(send, "https://api.instagram.com/oauth/access_token", {
      method: "POST",
      body,
    }),
  );
  const params = new URLSearchParams({
    grant_type: "ig_exchange_token",
    client_secret: c.secret,
    access_token: short.access_token,
  });
  return z
    .object({
      access_token: z.string().min(1),
      expires_in: z
        .number()
        .positive()
        .max(86400 * 90),
    })
    .parse(
      await read(
        send,
        "https://graph.instagram.com/access_token?" + params,
        {},
      ),
    );
}

export async function captions(
  c: Config,
  token: string,
  send: typeof fetch = fetch,
) {
  const access = graphAccess(token);
  const response = await read(
    send,
    access.origin +
      "/" +
      c.version +
      "/" +
      access.account +
      "/media?fields=caption&limit=25",
    { headers: { Authorization: "Bearer " + access.token } },
  );
  return z
    .object({ data: z.array(z.object({ caption: z.string().optional() })) })
    .parse(response)
    .data.map((x) => x.caption?.trim())
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 12000);
}
const metric = z.number().int().min(0).max(2147483647);
export type PendingPost = {
  format?: "Carousel" | "Reel" | "Video" | "Photo";
  external: string;
  title: string;
  published: string;
  permalink: string | null;
  likes?: number;
  comments?: number;
  reach?: number;
  saves?: number;
  shares?: number;
};
// Keep only a public post path. Never persist query strings or redirects.
export function postLink(input: unknown) {
  if (typeof input !== "string" || input.length > 2048) return null;
  try {
    const url = new URL(input);
    if (
      !["https://www.instagram.com", "https://instagram.com"].includes(
        url.origin,
      ) ||
      !/^\/(?:p|reel|tv)\/[\w-]{1,100}\/?$/.test(url.pathname)
    )
      return null;
    return url.origin + url.pathname;
  } catch {
    return null;
  }
}
const postSchema = z.object({
  id: z.string().regex(/^\d+$/),
  caption: z.string().optional(),
  media_type: z.string(),
  media_product_type: z.string().optional(),
  timestamp: z.string(),
  permalink: z.unknown().optional(),
  like_count: metric.nullish(),
  comments_count: metric.nullish(),
  insights: z
    .object({
      data: z.array(
        z.object({
          name: z.string(),
          values: z.array(z.object({ value: metric.nullish() })),
        }),
      ),
    })
    .nullish(),
});
export async function insights(
  c: Config,
  token: string,
  send: typeof fetch = fetch,
) {
  const basic =
    "id,caption,permalink,media_type,media_product_type,timestamp,like_count,comments_count";
  const fields = basic + ",insights.metric(reach,saved,shares)";
  let fallback: "permissions" | "metrics" | undefined;
  const access = graphAccess(token);
  const url = new URL(
    access.origin + "/" + c.version + "/" + access.account + "/media",
  );
  url.search = new URLSearchParams({ fields, limit: "25" }).toString();
  const pageSchema = z.object({
    data: z.array(z.unknown()).max(25),
    paging: z
      .object({
        next: z.string().optional(),
        cursors: z
          .object({ after: z.string().max(4096).optional() })
          .optional(),
      })
      .optional(),
  });
  const items: unknown[] = [],
    cursors = new Set<string>();
  const deadline = AbortSignal.timeout(24000);
  for (let i = 0; i < 8; i++) {
    const fetchPage = () =>
      read(
        send,
        url.toString(),
        {
          headers: { Authorization: "Bearer " + access.token },
          signal: deadline,
        },
        true,
      );
    const page = pageSchema.parse(
      await fetchPage().catch(async (error) => {
        if (
          fallback ||
          !(error instanceof InsightError) ||
          (error.issue !== "permissions" && error.issue !== "metrics")
        )
          throw error;
        // Some grants permit media reads without aggregate Insights.
        // Retry exactly once with fewer fields and keep the partial posts unranked.
        fallback = error.issue;
        url.searchParams.set("fields", basic);
        return fetchPage();
      }),
    );
    items.push(...page.data);
    const after = page.paging?.cursors?.after;
    if (!page.paging?.next || !after || cursors.has(after) || !page.data.length)
      break;
    // Rebuild the request on the original Graph origin, never follow a supplied URL with credentials.
    cursors.add(after);
    url.searchParams.set("after", after);
  }
  // A media edge can reject the expanded fields even when individual posts
  // support Insights. Do not retry an explicit denial or go past the shared deadline.
  if (fallback === "metrics") {
    const lookedUp = new Set<string>();
    for (
      let i = 0;
      i < items.length && lookedUp.size < 10 && !deadline.aborted;
      i++
    ) {
      const parsed = postSchema.safeParse(items[i]);
      if (
        !parsed.success ||
        parsed.data.insights ||
        lookedUp.has(parsed.data.id)
      )
        continue;
      const post = parsed.data;
      lookedUp.add(post.id);
      const individual = new URL(
        "/" + c.version + "/" + post.id + "/insights",
        access.origin,
      );
      individual.searchParams.set("metric", "reach,saved,shares");
      try {
        const data = await read(
          send,
          individual.href,
          {
            headers: { Authorization: "Bearer " + access.token },
            signal: deadline,
          },
          true,
        );
        items[i] = { ...post, insights: postSchema.shape.insights.parse(data) };
      } catch (error) {
        if (error instanceof InsightError) {
          if (error.issue === "permissions") {
            fallback = "permissions";
            break;
          }
          if (error.issue === "access" || error.issue === "limits") throw error;
          if (error.issue === "metrics") continue;
        }
        break;
      }
    }
  }
  const pending = new Map<string, PendingPost>();
  const rows = items.flatMap((item) => {
    const parsed = postSchema.safeParse(item);
    if (!parsed.success) return [];
    const p = parsed.data;
    const value = (name: string) =>
      p.insights?.data.find((x) => x.name === name)?.values[0]?.value ??
      undefined;
    const published = new Date(p.timestamp),
      reach = value("reach"),
      saves = value("saved"),
      shares = value("shares");
    if (!Number.isFinite(+published)) return [];
    const external = "ig:" + p.id,
      title =
        p.caption?.trim().split("\n")[0].slice(0, 160) ||
        "Instagram post " + p.id,
      permalink = postLink(p.permalink);
    const format =
      p.media_type === "CAROUSEL_ALBUM"
        ? "Carousel"
        : p.media_product_type === "REELS"
          ? "Reel"
          : p.media_type === "VIDEO"
            ? "Video"
            : "Photo";
    if (
      !reach ||
      shares === undefined ||
      saves === undefined ||
      p.like_count == null ||
      p.comments_count == null
    ) {
      pending.set(external, {
        external,
        format,
        title,
        permalink,
        published: published.toISOString(),
        reach,
        likes: p.like_count ?? undefined,
        comments: p.comments_count ?? undefined,
        shares,
        saves,
      });
      return [];
    }
    return [
      {
        external,
        title,
        permalink,
        platform: "Instagram",
        format,
        intent: "Unclassified",
        published,
        reach,
        likes: p.like_count,
        saves,
        shares,
        comments: p.comments_count,
      },
    ];
  });
  for (const row of rows) pending.delete(row.external);
  return {
    limited: !!fallback && (pending.size > 0 || !rows.length),
    denied: fallback === "permissions",
    unranked: [...pending.values()],
    rows: [...new Map(rows.map((row) => [row.external, row])).values()],
    skipped: items.length - rows.length,
  };
}
export async function refreshToken(token: string, send: typeof fetch = fetch) {
  if (graphAccess(token).account !== "me")
    throw Error("Reconnect through Unified Login");
  const url =
    "https://graph.instagram.com/refresh_access_token?" +
    new URLSearchParams({
      grant_type: "ig_refresh_token",
      access_token: token,
    });
  const data = await read(send, url, {});
  const result = z
    .object({
      access_token: z.string().min(1),
      expires_in: z
        .number()
        .positive()
        .max(90 * 86400),
    })
    .parse(data);
  return {
    token: result.access_token,
    expires: new Date(Date.now() + result.expires_in * 1000),
  };
}
function inboxEndpoint(c: Config, token: string, account: string) {
  const access = graphAccess(token);
  if (
    !/^\d{1,40}$/.test(account) ||
    (access.account !== "me" && access.account !== account)
  )
    throw Error("Invalid Instagram account");
  return {
    url: access.origin + "/" + c.version + "/" + account + "/subscribed_apps",
    headers: { Authorization: "Bearer " + access.token },
  };
}

// A subscription is separate from proof that the callback received an event.
// Never mistake another app on the same account for our own subscription.
export async function inboxSubscription(
  c: Config,
  token: string,
  account: string,
  send: typeof fetch = fetch,
) {
  const { url, headers } = inboxEndpoint(c, token, account);
  const result = z
    .object({
      data: z
        .array(
          z.object({
            id: z.string().regex(/^\d{1,40}$/),
            subscribed_fields: z.array(z.string()).optional(),
          }),
        )
        .max(100),
      paging: z.object({ next: z.string().optional() }).optional(),
    })
    .parse(await read(send, url, { method: "GET", headers }));
  const apps = result.data.filter((app) => app.id === c.client_id);
  if (!apps.length && !result.paging?.next) return "missing";
  const fields = apps[0]?.subscribed_fields;
  if (apps.length !== 1 || !fields) return "unknown";
  const dm = fields.includes("messages"),
    comment = fields.includes("comments");
  if (dm && comment) return "both";
  if (dm) return "dm";
  if (comment) return "comment";
  return "missing";
}

export async function subscribe(
  c: Config,
  token: string,
  account: string,
  send: typeof fetch = fetch,
) {
  const { url, headers } = inboxEndpoint(c, token, account);
  const data = await read(send, url, {
    method: "POST",
    body: new URLSearchParams({ subscribed_fields: "comments,messages" }),
    headers,
  });
  return z.object({ success: z.literal(true) }).parse(data);
}
