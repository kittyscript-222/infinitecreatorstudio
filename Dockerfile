FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS base
WORKDIR /studio
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./

FROM base AS build
RUN --mount=type=secret,id=ca_bundle --mount=type=cache,target=/root/.npm \
    if [ -f /run/secrets/ca_bundle ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca_bundle; fi; \
    npm ci --fetch-retries=1 --no-audit --no-fund
COPY . .
RUN npm run build && rm -rf .next/cache && npm prune --offline --omit=dev --no-audit --no-fund

FROM base AS runtime
ENV NODE_ENV=production PORT=3000
COPY --from=build /studio/node_modules ./node_modules
COPY --from=build /studio/.next ./.next
COPY next.config.mjs tsconfig.json ./
COPY lib/ ./lib/
COPY public/licenses/ ./public/licenses/
COPY scripts/agents.ts scripts/domains.ts scripts/health.mjs scripts/lifecycle.ts scripts/mail.ts scripts/migrate.ts scripts/owner.ts scripts/publish.ts scripts/readiness.ts scripts/scan-server.ts scripts/scan-health.ts scripts/refresh.ts scripts/worker-health.ts scripts/worker.ts ./scripts/
COPY drizzle/ ./drizzle/
RUN chmod -R a+rX public lib scripts drizzle package.json package-lock.json next.config.mjs tsconfig.json
USER node
EXPOSE 3000
CMD ["node","node_modules/next/dist/bin/next","start"]
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD ["node","scripts/health.mjs"]
