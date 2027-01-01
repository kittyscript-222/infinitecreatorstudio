// Resolve only public Instagram permalinks. Never forward browser headers,
// cookies, share tokens or a caller-provided download URL to another host.
export function permalink(value: string) {
  if (value.length > 2048) return;
  try {
    const url = new URL(
      value.trim().replace(/^(?=(?:www\.|m\.)?instagram\.com\/)/i, "https://"),
    );
    if (
      ![
        "https://instagram.com",
        "https://www.instagram.com",
        "https://m.instagram.com",
      ].includes(url.origin) ||
      url.username ||
      url.password
    )
      return;
    const match = url.pathname.match(
      /^\/(?:[\w.]{1,30}\/)?(reels?|p)\/([\w-]{5,64})\/?$/,
    );
    if (!match) return;
    return (
      "https://www.instagram.com/" +
      (match[1] === "p" ? "p" : "reel") +
      "/" +
      match[2] +
      "/"
    );
  } catch {
    return;
  }
}

function mediaURL(raw: string) {
  try {
    const url = new URL(raw.replace(/&(?:amp|#38|#x26);/gi, "&"));
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !/\.(?:cdninstagram\.com|fbcdn\.net)$/.test(url.hostname)
    )
      return;
    return url.href;
  } catch {
    return;
  }
}

export function publicVideo(html: string, link: string) {
  const code = link.split("/").at(-2)!;
  // A login page, carousel of related posts or challenge must not become a reference.
  if (
    /<form[^>]+action=["'][^"']*\/(?:accounts\/login|challenge)\//i.test(html)
  )
    return;
  for (const tag of html.match(/<meta\b[^>]{1,12000}>/gi) ?? []) {
    if (
      !/(?:property|name)=["']og:video(?::(?:url|secure_url))?["']/i.test(tag)
    )
      continue;
    const url = mediaURL(tag.match(/\bcontent=["']([^"']+)["']/i)?.[1] ?? "");
    if (url) return url;
  }
  for (const tag of html.match(/<(?:video|source)\b[^>]{1,12000}>/gi) ?? []) {
    const url = mediaURL(tag.match(/\bsrc=["']([^"']+)["']/i)?.[1] ?? "");
    if (url) return url;
  }
  // Some public embeds supply a serialized player instead of a video tag.
  for (const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    const data = script[1]
      .replace(/\\u0022/gi, '"')
      .replace(/&quot;/g, '"')
      .replace(/\\+"/g, '"')
      .replace(/\\{2,}/g, "\\");
    if (!data.includes(code)) continue;
    const codes = [
      ...data.matchAll(/"(?:shortcode|code)"\s*:\s*"([\w-]{5,64})"/g),
    ];
    if (codes.length && !codes.some((m) => m[1] === code)) continue;
    for (const item of data.matchAll(
      /"(?:video_url|contentUrl|contentURL)"\s*:\s*"([^"]{1,12000})"|"video_versions"\s*:\s*\[\s*\{[^{}]{0,2048}?"url"\s*:\s*"([^"]{1,12000})"/g,
    )) {
      if (codes.length > 1) {
        const prior = codes.filter((m) => m.index! <= item.index!).at(-1);
        if (prior?.[1] !== code) continue;
      }
      try {
        const url = mediaURL(JSON.parse('"' + (item[1] ?? item[2]) + '"'));
        if (url) return url;
      } catch {
        continue;
      }
    }
  }
}

async function pageText(res: Response) {
  if (
    !res.body ||
    !res.ok ||
    !res.headers.get("content-type")?.includes("text/html")
  ) {
    await res.body?.cancel();
    return "";
  }
  const reader = res.body.getReader(),
    decoder = new TextDecoder();
  let html = "",
    size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4 * 1024 * 1024) break;
      html += decoder.decode(value, { stream: true });
    }
    return html + decoder.decode();
  } finally {
    await reader.cancel();
  }
}

export async function importPublicReel(
  value: string,
  signal: AbortSignal,
  send = fetch,
) {
  const link = permalink(value);
  if (!link) return new Response(null, { status: 400 });
  const options = {
    redirect: "manual",
    credentials: "omit",
    cache: "no-store",
    signal,
  } as const;
  const id = link.split("/").at(-2);
  const pages = [
    link + "embed/",
    link,
    "https://www.instagram.com/p/" + id + "/embed/captioned/",
  ];
  const seen = new Set<string>();
  const diagnostics: string[] = [];
  for (const address of pages) {
    let target = address,
      page: Response | undefined;
    // Public reel links may canonicalize to a creator's profile path. Refuse
    // account, login and off-site redirects, even if the response is a 30x.
    for (let hop = 0; hop < 3; hop++) {
      if (seen.has(target)) break;
      seen.add(target);
      const response = await send(target, {
        ...options,
        headers: { Accept: "text/html" },
      });
      diagnostics.push("page-" + response.status);
      if (response.status < 300 || response.status >= 400) {
        page = response;
        break;
      }
      await response.body?.cancel();
      const location = response.headers.get("location");
      if (!location) break;
      const next = new URL(location, target);
      if (
        !["https://www.instagram.com", "https://instagram.com"].includes(
          next.origin,
        ) ||
        next.username ||
        next.password
      )
        break;
      const path = next.pathname.match(
        /^\/(?:[\w.]{1,30}\/)?(?:reels?|p)\/([\w-]+)(?:\/embed(?:\/captioned)?)?\/?$/,
      );
      if (!path || path[1] !== id) break;
      target = next.origin + next.pathname;
    }
    if (!page) continue;
    if ([401, 403, 429].includes(page.status)) {
      await page.body?.cancel();
      break;
    }
    const html = await pageText(page);
    const src = publicVideo(html, link);
    diagnostics.push(
      src
        ? "media"
        : html.includes("/accounts/login/")
          ? "login"
          : html.includes("video_versions")
            ? "versions"
            : html.includes("video_url")
              ? "video"
              : html.includes("og:image")
                ? "poster"
                : "no-media",
    );
    if (!src) continue;
    const res = await send(src, {
      ...options,
      headers: { Accept: "video/mp4,video/webm" },
    });
    diagnostics.push("cdn-" + res.status);
    const mime = res.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();
    if (
      !res.body ||
      res.status !== 200 ||
      !mime ||
      !["video/mp4", "video/webm", "application/octet-stream"].includes(mime)
    ) {
      await res.body?.cancel();
      continue;
    }
    const max = 80 * 1024 * 1024;
    if (Number(res.headers.get("content-length")) > max) {
      await res.body.cancel();
      return new Response(null, { status: 413 });
    }
    let size = 0;
    const bounded = res.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, out) {
          size += chunk.length;
          if (size > max) {
            out.error(Error("Reference too large"));
            return;
          }
          out.enqueue(chunk);
        },
      }),
    );
    return new Response(bounded, {
      headers: {
        "Content-Type": mime === "video/webm" ? mime : "video/mp4",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  }
  if (process.env.NODE_ENV === "production")
    console.info("reference.unavailable", diagnostics.join(","));
  return new Response(null, { status: 422 });
}
