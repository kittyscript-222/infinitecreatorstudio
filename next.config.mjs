const config = {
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
          "Content-Security-Policy":
            "default-src 'self'; script-src 'self' 'unsafe-inline' " +
            (process.env.NODE_ENV === "development" ? "'unsafe-eval'" : "") +
            "; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https://checkout.stripe.com https://connect.stripe.com https://billing.stripe.com",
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
