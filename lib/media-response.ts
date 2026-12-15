export function mediaResponse(
  req: Request,
  bytes: Buffer,
  mime: "video/mp4" | "audio/mpeg",
) {
  const size = bytes.length,
    range = req.headers.get("range");
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    "X-Robots-Tag": "noindex",
  });
  let start = 0,
    end = size - 1;
  if (range) {
    const match = /^bytes=(\d+)-(\d*)$/.exec(range);
    if (
      !match ||
      Number(match[1]) >= size ||
      (match[2] && Number(match[2]) < Number(match[1]))
    )
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": "bytes */" + size },
      });
    start = Number(match[1]);
    end = match[2] ? Math.min(end, Number(match[2])) : end;
    headers.set("Content-Range", "bytes " + start + "-" + end + "/" + size);
  }
  headers.set("Content-Length", String(end - start + 1));
  return new Response(
    req.method === "HEAD"
      ? null
      : new Uint8Array(bytes.subarray(start, end + 1)),
    { status: range ? 206 : 200, headers },
  );
}
