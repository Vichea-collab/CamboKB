# syntax=docker/dockerfile:1.7
# Build context: repository root.  docker build -f infra/docker/notification.Dockerfile .

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/service-kit/package.json packages/service-kit/
COPY apps/notification/package.json apps/notification/
RUN npm ci --workspace @cambo/notification --include-workspace-root
COPY packages/shared packages/shared
COPY packages/service-kit packages/service-kit
COPY apps/notification apps/notification
RUN npm run build --workspace @cambo/notification \
 && npm prune --omit=dev --workspace @cambo/notification --include-workspace-root

FROM node:22-alpine
RUN apk add --no-cache tini
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules node_modules
COPY --from=build --chown=node:node /app/apps/notification/package.json apps/notification/package.json
COPY --from=build --chown=node:node /app/apps/notification/dist apps/notification/dist
COPY --from=build --chown=node:node /app/apps/notification/migrations apps/notification/migrations
USER node
WORKDIR /app/apps/notification
EXPOSE 4300
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:4300/healthz || exit 1
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/server.js"]
