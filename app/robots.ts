import type { MetadataRoute } from "next";
export default function robots(): MetadataRoute.Robots {
  const origin = "https://www.infinitecreatorstudio.io";
  return process.env.APP_URL === origin
    ? {
        rules: {
          userAgent: "*",
          allow: "/",
          disallow: ["/api/", "/ops", "/login", "/join/"],
        },
        sitemap: origin + "/sitemap.xml",
      }
    : { rules: { userAgent: "*", disallow: "/" } };
}
