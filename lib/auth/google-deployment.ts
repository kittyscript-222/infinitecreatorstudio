// Pin only public client ID fingerprints. Rotating a client secret needs no changes.
export function matchesGoogleClient(
  origin: string | undefined,
  fingerprint: string,
) {
  if (origin === "https://www.infinitecreatorstudio.io")
    return fingerprint === "bdb379467cdfb2cc";
  if (origin === "https://infinitecreatorstudio-staging.vercel.app")
    return fingerprint === "6462c1a8319bd0ff";
  return false;
}
