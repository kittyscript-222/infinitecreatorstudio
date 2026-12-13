import type { MetadataRoute } from "next";
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    "/",
    "/editor",
    "/terms",
    "/privacy",
    "/data-deletion",
    "/disclaimer",
  ].map((path) => ({ url: "https://www.infinitecreatorstudio.io" + path }));
}
