const config = {
  outputFileTracingIncludes: {
    "/*": [
      "./supabase-ca.crt",
      "./public/typefaces/*",
      "./node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-*.woff2",
      "./node_modules/@fontsource-variable/caveat/files/caveat-latin-wght-normal.woff2",
      "./node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
    ],
  },
  serverExternalPackages: ["@napi-rs/canvas"],
  logging: {
    incomingRequests: {
      ignore: [
        /publish\/media/,
        /store.*download|join|audience|agents/,
        /meta.*data-deletion/,
        /webhooks\/instagram/,
        /instagram.*callback/,
        /api\/auth\/callback/,
      ],
    },
  },
  devIndicators: false,
  poweredByHeader: false,
  experimental: { cpus: 2 },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: Object.entries({
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "no-referrer",
          "Permissions-Policy": "camera=(), geolocation=(), microphone=(self)",
        }).map(([key, value]) => ({ key, value })),
      },
      ...["/", "/s/:handle"].map((source) => ({
        source,
        headers: [{ key: "Referrer-Policy", value: "same-origin" }],
      })),
    ];
  },
};
export default config;
