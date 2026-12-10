# syntax=docker/dockerfile:1.7
# Build context: repository root.  docker build -f infra/docker/report.Dockerfile .
# Debian (not Alpine) for its headless-only Chromium (smaller than the full browser), and Noto fonts, which render
# Khmer addresses on invoices.

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV PUPPETEER_SKIP_DOWNLOAD=true
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/service-kit/package.json packages/service-kit/
COPY apps/report/package.json apps/report/
RUN npm ci --workspace @cambo/report --include-workspace-root
COPY packages/shared packages/shared
COPY packages/service-kit packages/service-kit
COPY apps/report apps/report
RUN npm run build --workspace @cambo/report \
 && npm prune --omit=dev --workspace @cambo/report --include-workspace-root

FROM node:22-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium-headless-shell fonts-noto-core fonts-khmeros tini ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PUPPETEER_SKIP_DOWNLOAD=true CHROME_PATH=/usr/bin/chromium-headless-shell
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules node_modules
COPY --from=build --chown=node:node /app/apps/report/package.json apps/report/package.json
COPY --from=build --chown=node:node /app/apps/report/dist apps/report/dist
COPY --from=build --chown=node:node /app/apps/report/migrations apps/report/migrations
COPY --from=build --chown=node:node /app/apps/report/templates apps/report/templates
USER node
WORKDIR /app/apps/report
EXPOSE 4200
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:4200/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/server.js"]
