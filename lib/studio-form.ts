export function studioForm(req: Request, origin: string) {
  // A native POST under Referrer-Policy: no-referrer sends Origin: null.
  // Require positive same-origin browser metadata in that case.
  const source = req.headers.get("origin");
  const localForm =
    source === "null" &&
    req.headers.get("sec-fetch-site") === "same-origin" &&
    req.headers.get("sec-fetch-mode") === "navigate";
  return !(
    !origin ||
    req.headers.get("host") !== new URL(origin).host ||
    (source !== origin && !localForm) ||
    req.headers.get("content-type")?.split(";")[0] !==
      "application/x-www-form-urlencoded"
  );
}
