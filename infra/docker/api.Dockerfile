# syntax=docker/dockerfile:1.7
# Build context: repository root.  docker build -f infra/docker/api.Dockerfile .

FROM node:22-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/service-kit/package.json packages/service-kit/
COPY apps/api/package.json apps/api/
RUN npm ci --workspace @cambo/api --include-workspace-root
COPY packages/shared packages/shared
COPY packages/service-kit packages/service-kit
COPY apps/api apps/api
RUN npx prisma generate --schema apps/api/prisma/schema.prisma \
 && npm run build --workspace @cambo/api \
 && npm prune --omit=dev --workspace @cambo/api --include-workspace-root

FROM node:22-alpine
RUN apk add --no-cache openssl tini
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules node_modules
COPY --from=build --chown=node:node /app/apps/api/package.json apps/api/package.json
COPY --from=build --chown=node:node /app/apps/api/prisma apps/api/prisma
COPY --from=build --chown=node:node /app/apps/api/dist apps/api/dist
USER node
WORKDIR /app/apps/api
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:4000/healthz || exit 1
ENTRYPOINT ["/sbin/tini", "--"]
# Apply pending migrations, then start. Safe to run on every boot.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
