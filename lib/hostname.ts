export function validHost(h: string) {
  return (
    h.length <= 245 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){2,}[a-z]{2,63}$/.test(h) &&
    !/(^|\.)(local|localhost|internal|arpa|onion)$/.test(h)
  );
}
export function customHost(h: string) {
  const dest = process.env.STOREFRONT_CNAME;
  return (
    !!dest &&
    validHost(dest) &&
    validHost(h) &&
    h !== dest &&
    h !== new URL(process.env.APP_URL!).hostname &&
    h !== process.env.ADMIN_HOST?.split(":")[0]
  );
}
