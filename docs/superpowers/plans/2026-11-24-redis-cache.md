# Redis cache and shared rate limiter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Redis container, a fail-open catalogue cache and a Redis-backed rate limiter to the api, with metrics, a Grafana panel, tests, CI and docs.

**Architecture:** One new module `api/src/lib/cache.ts` (a `Cache` with a versioned key scheme over a tiny `CacheStore` interface; `RedisCacheStore` in production, `MemoryCacheStore` in tests) is injected into the api as `AppDeps.cache`. The three public catalogue routes read through it; admin catalogue writes and order stock changes bump the catalogue version (one `INCR`). `limiter()` takes the Redis client from `deps.cache.redis` when present. With no `REDIS_URL`, everything behaves exactly as today.

**Tech Stack:** TypeScript, Express 5, Prisma, Vitest + Supertest, `ioredis`, `rate-limit-redis` (with the existing `express-rate-limit` 8), Docker Compose, Prometheus/Grafana.

**Spec:** `docs/superpowers/specs/2026-11-24-redis-cache-design.md`

## Global Constraints

- Work on a new branch `feat/redis-cache` from `main` (84dcf8e). Do not touch the report service, `docker-compose.small.yml`, or anything on the `small-server` branch. Commit messages follow the repo's `feat(scope): ...` style and end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Redis image `redis:7-alpine`, command `--maxmemory ${REDIS_MAXMEMORY:-64mb} --maxmemory-policy allkeys-lru --save "" --appendonly no`; no published port; production requires `REDIS_PASSWORD`, the local stack runs without one.
- `REDIS_URL` is optional. Unset means: no cache, in-memory rate limiter, today's behaviour. Local dev, `npm test` and the CI `test` job must pass with it unset.
- Cache TTL is 30 seconds. Only these responses are cached: `GET /categories`, `GET /banners`, `GET /products` (list, search, filters). Never product detail, `by-ids`, or anything per user.
- Checkout, quoting and stock checks read PostgreSQL only, never the cache.
- Redis down must not break the shop: cache falls back to the loader, the limiter passes requests through (`passOnStoreError: true`) and logs a warning. `/readyz` does not include Redis.
- ioredis fails fast: no offline queue, one retry, command timeout about 100 ms.
- Metric: `cache_requests_total{cache="catalog",result="hit|miss|error"}`.
- Existing `Cache-Control: public, max-age=15, stale-while-revalidate=60` headers stay.
- Commands: tests `npm test --workspace api` (needs the local Postgres the other api tests use), `npm run lint`, `npm run typecheck`.

## Review Focus

1. Redis unreachable at start, or dying mid-run: the shop still answers and the limiter lets requests through (tests in Tasks 2, 3, 4, 5).
2. An admin edit, an order, a cancellation or a KHQR expiry followed at once by a list request: never shows the old stock, price or name (Task 4).
3. Odd search text (unicode, `:`, `*`, spaces, 100 characters) maps to distinct, safe keys and returns the right products (Task 3).
4. A failing loader or a non-200 response is never cached (Task 2).
5. Redis evicts the version key under memory pressure: staleness stays bounded by the 30-second TTL (Task 2).

---

### Task 1: Branch, dependencies, config, Redis client

**Files:**
- Modify: `api/package.json`, `package-lock.json` (via `npm install --workspace api ioredis rate-limit-redis`), `api/src/config.ts`, `api/src/config.test.ts`
- Create: `api/src/lib/redis.ts`

**Interfaces:**
- Produces: `Config.redisUrl?: string`; `createRedis(url: string, logger: Logger): Redis` (an `ioredis` client with the fail-fast options above and an error listener that logs a warning, throttled so a dead Redis does not flood the logs).

- [ ] **Step 1:** `git switch -c feat/redis-cache`. Run `npm install --workspace api ioredis rate-limit-redis`; read each package's README for the current `RedisStore` and client option names before using them.
- [ ] **Step 2: Write failing tests** in `config.test.ts`: `redisUrl is undefined when REDIS_URL is unset`; `redisUrl is undefined when REDIS_URL is an empty string` (Compose passes unset variables as empty); `redisUrl is read when REDIS_URL=redis://redis:6379`; `loadConfig throws for REDIS_URL=http://x` (must be `redis://` or `rediss://`).
- [ ] **Step 3:** Run `npm test --workspace api -- config` and see them fail.
- [ ] **Step 4:** Add `REDIS_URL` to the zod schema and `redisUrl` to `Config`/`loadConfig`. Implement `createRedis` in `api/src/lib/redis.ts`.
- [ ] **Step 5:** Re-run the config tests (pass) and `npm run typecheck`.
- [ ] **Step 6:** Commit `feat(api): REDIS_URL setting and Redis client`.

---

### Task 2: The cache module

**Files:**
- Create: `api/src/lib/cache.ts`, `api/src/lib/cache.test.ts`

**Interfaces:**
- Produces (all exported from `cache.ts`):
  - `interface CacheStore { get(key: string): Promise<string | null>; set(key: string, value: string, ttlSeconds: number): Promise<void>; incr(key: string): Promise<number>; }`
  - `class MemoryCacheStore implements CacheStore` (constructor `(now: () => number = Date.now)`; honours TTL by that clock; has `delete(key: string): void` for tests).
  - `class RedisCacheStore implements CacheStore` (constructor `(redis: Redis)`).
  - `type CacheScope = 'catalog'`
  - `type Cache = { enabled: boolean; redis: Redis | null; cached<T>(scope: CacheScope, key: string, loader: () => Promise<T>): Promise<T>; invalidate(scope: CacheScope): Promise<void>; }`
  - `createCache(opts: { store: CacheStore | null; redis?: Redis | null; ttlSeconds?: number; metrics: Metrics; logger: Logger }): Cache` — `ttlSeconds` defaults to 30; registers the `cache_requests_total` counter on `metrics`.
- Key scheme: version key `cache:<scope>:version` (missing reads as 0); data key `cache:<scope>:v<version>:<key>`; `invalidate` is one `incr` of the version key.

- [ ] **Step 1: Write failing tests** in `cache.test.ts` using `MemoryCacheStore` and a `FailingStore` (every method rejects):
  - `serves the second call from the store`: loader runs once, both calls return equal values.
  - `different keys do not collide`.
  - `invalidate makes the next call run the loader again`.
  - `entries expire after the ttl`: fake clock, call at t=0, advance 31 s, loader runs again.
  - `a version key lost from the store never serves entries older than the ttl` (Review Focus 5): call, `store.delete('cache:catalog:version')`, advance 31 s, loader runs again.
  - `a failing store falls back to the loader and never throws`; the counter records `error`.
  - `invalidate never throws when the store fails`.
  - `a loader error is rethrown and not cached` (Review Focus 4): second call runs the loader again.
  - `with a null store it just runs the loader and enabled is false`.
  - `counts hit, miss and error` by reading the Prometheus text from the `Metrics` object (see `service-kit/src/metrics.ts` and its test for the accessor).
- [ ] **Step 2:** Run `npm test --workspace api -- cache` and see them fail.
- [ ] **Step 3:** Implement the module. `cached` reads the version, then the data key; on any store error it counts `error`, logs a warning and returns `await loader()`; store writes are best-effort. Values are `JSON.stringify`/`parse`.
- [ ] **Step 4:** Re-run the tests (pass).
- [ ] **Step 5:** Commit `feat(api): versioned cache with fail-open store`.

---

### Task 3: Wire the cache into the app and the catalogue routes

**Files:**
- Modify: `api/src/http/app.ts` (add `cache: Cache` to `AppDeps`), `api/src/server.ts`, `api/test/helpers.ts`, `api/src/modules/catalog/routes.ts`, `api/src/modules/catalog/catalog.test.ts`

**Interfaces:**
- Consumes: `createCache`, `createRedis`, `RedisCacheStore`, `MemoryCacheStore` (Tasks 1–2).
- Produces: `AppDeps.cache: Cache`; in `helpers.ts`, `createTestApp` defaults `cache` to `createCache({ store: null, metrics, logger })` (disabled, so existing tests are unchanged) and accepts a `cache` override; export `memoryCache(): Cache` (a `MemoryCacheStore`-backed cache) for tests.

- [ ] **Step 1: Write failing tests** in `catalog.test.ts`, in a new `describe('catalogue cache')` using `createTestApp({ cache: memoryCache() })`:
  - `serves a repeated product list from the cache`: warm `/api/v1/products`, rename the product directly in the database, the second request still shows the old name.
  - `shows the change after the catalogue is invalidated`: same, then `await ctx.deps.cache.invalidate('catalog')`, now the new name.
  - `keeps different queries apart`: `?q=mouse` then `?q=keyboard` return their own results; also `?category=`, `?page=`, `?minPrice=` variants.
  - `search text with unicode, ":", "*" and spaces is cached under its own key and returns the right products` (Review Focus 3), including a 100-character query.
  - `caches categories and banners the same way`.
  - `does not cache product detail or by-ids`: rename the product, both reflect it at once.
  - `keeps the Cache-Control header on cached responses`.
- [ ] **Step 2:** Run `npm test --workspace api -- catalog` and see the new ones fail.
- [ ] **Step 3:** Add `cache` to `AppDeps`; in `server.ts` build `createRedis` + `RedisCacheStore` when `config.redisUrl` is set (else `store: null`), pass the same `metrics` to `createCache`, and `quit()` Redis in `shutdown`. In `routes.ts` wrap the three routes with `deps.cache.cached('catalog', key, loader)`; the loader is the existing query plus serialization, the products key is `products:` + a SHA-1 of the validated query fields in a fixed order. Validation still runs before the cache.
- [ ] **Step 4:** Run the whole `npm test --workspace api` (all green) and `npm run typecheck`.
- [ ] **Step 5:** Commit `feat(api): cache the public catalogue reads`.

---

### Task 4: Invalidate on admin writes and stock changes

**Files:**
- Create: `api/src/modules/catalog/cache-invalidation.ts`, `api/src/modules/catalog/cache-invalidation.test.ts`
- Modify: `api/src/modules/admin.ts`, `api/src/modules/orders/orders.ts` (`createOrder`), `api/src/modules/orders/status.ts` (`changeOrderStatus`), `api/src/modules/payments/khqr.ts` (`expirePayment`)

**Interfaces:**
- Produces: `invalidateCatalogOnWrite(deps: AppDeps): RequestHandler` — on `res.on('finish')`, when the method is not GET/HEAD and the status is below 400, calls `deps.cache.invalidate('catalog')`; mounted in `admin.ts` before the routers for the paths `/products`, `/categories`, `/banners`.
- Stock paths call `await deps.cache.invalidate('catalog')` after their transaction commits (never inside it), best effort.

- [ ] **Step 1: Write failing tests** in `cache-invalidation.test.ts` (`createTestApp({ cache: memoryCache() })`, `signedInAgent` as admin, warm the public list first each time):
  - `an admin product edit shows on the next public list`.
  - `it.each` over a product, a category and a banner write: each one shows on the next list.
  - `a rejected admin write (400) does not invalidate` (spy on `ctx.deps.cache.invalidate`), and `admin GET requests do not invalidate`.
  - `placing an order shows the lower stock at once`: stock 1, after the order the list shows `isSoldOut: true`.
  - `an admin cancellation shows the stock back at once`.
  - `a KHQR expiry shows the stock back at once` (reuse the KHQR test helpers in `payments/khqr.test.ts`).
  - `an order and an admin edit still succeed when the cache store is failing` (Review Focus 1): use a `FailingStore` cache.
- [ ] **Step 2:** Run and see them fail.
- [ ] **Step 3:** Implement the middleware and the four call sites.
- [ ] **Step 4:** Run the full api suite and `npm run typecheck`.
- [ ] **Step 5:** Commit `feat(api): clear the catalogue cache when data or stock changes`.

---

### Task 5: Rate limiter on Redis

**Files:**
- Modify: `api/src/http/middleware/rate-limit.ts`, and its call sites in `api/src/modules/auth/routes.ts` (5 uses), `api/src/modules/payments/routes.ts` (1), `api/src/modules/orders/routes.ts` (1)
- Create: `api/src/http/middleware/rate-limit.test.ts`

**Interfaces:**
- Consumes: `Cache.redis` (Task 2/3).
- Produces: `limiter(deps: Pick<AppDeps, 'cache'>, max: number, windowMs: number, opts?: { skipSuccessfulRequests?: boolean }): RequestHandler` (new first parameter; limits, messages and the 429 body `RATE_LIMITED` unchanged). With `deps.cache.redis` it uses a `rate-limit-redis` store with prefix `rl:` and `passOnStoreError: true`.

- [ ] **Step 1: Write failing tests** in `rate-limit.test.ts` on a small Express app that mounts `limiter(deps, 3, 60_000)`:
  - `without Redis the 4th request in the window is 429 with code RATE_LIMITED`.
  - `with an unreachable Redis (createRedis("redis://127.0.0.1:1")) requests still pass and never return 500` (Review Focus 1; runs everywhere).
  - `describe.skipIf(!process.env.REDIS_URL_TEST)`: `two limiters sharing one Redis count together`: 2 requests through limiter A and 2 through limiter B, the 4th overall is 429; `flushdb` before each test.
- [ ] **Step 2:** Run and see them fail.
- [ ] **Step 3:** Implement the new signature and update the 7 call sites (each router already has `deps`); update the doc comment on `limiter`.
- [ ] **Step 4:** Run the full api suite (with and without `REDIS_URL_TEST=redis://localhost:6379/1` against a local Redis if available) and `npm run typecheck`.
- [ ] **Step 5:** Commit `feat(api): rate limits kept in Redis when available`.

---

### Task 6: Containers, environment, deployment docs

**Files:**
- Modify: `docker-compose.yml`, `docker-compose.prod.yml`, `api/.env.example`, `.env.production.example`, `docs/deployment.md`

**Interfaces:**
- Produces: a `redis` service (both files) with the command and a `redis-cli ping` health check; the api gets `REDIS_URL` and `depends_on: redis: { condition: service_started }` (not `service_healthy`: Redis is optional). Prod: `REDIS_URL: redis://:${REDIS_PASSWORD}@redis:6379`, `--requirepass ${REDIS_PASSWORD:?set REDIS_PASSWORD in .env.production}`, and a health check that sends the password. Document `REDIS_PASSWORD` (generate with `openssl rand -hex 24`, letters and digits only so the URL needs no encoding) and `REDIS_MAXMEMORY` in the two env examples and `docs/deployment.md`.

- [ ] **Step 1:** Add the service and wiring, following each file's existing anchors and logging conventions.
- [ ] **Step 2: Verify config:** `docker compose config -q` passes; `docker compose -f docker-compose.prod.yml config -q` with `REDIS_PASSWORD` unset fails with a message naming `REDIS_PASSWORD`, and passes with it set.
- [ ] **Step 3: Verify it runs:** `docker compose up -d --build db redis api web`, then `docker compose exec redis redis-cli ping` prints `PONG`; `redis-cli config get maxmemory-policy` shows `allkeys-lru`; two `curl http://localhost:8080/api/v1/products` calls and then `redis-cli dbsize` is above 0; `docker compose stop redis` and the same `curl` still returns 200. Do not touch the live production stack.
- [ ] **Step 4:** Commit `feat(deploy): Redis container for the api cache`.

---

### Task 7: Metrics panel, smoke test, CI

**Files:**
- Modify: `observability/grafana/dashboards/services.json`, `scripts/smoke.sh`, `.github/workflows/ci.yml`, `docs/observability.md`

**Interfaces:**
- Produces: two panels in the services dashboard row "The shop and how the services talk to each other", placed below the last row (ids 32 and 33): a stat "Cache hit ratio (5 min)" with `sum(rate(cache_requests_total{result="hit"}[5m])) / clamp_min(sum(rate(cache_requests_total{result=~"hit|miss"}[5m])), 0.000001)` (percent unit) and a timeseries "Cache requests, by result" with `sum by (result) (rate(cache_requests_total[5m]))`; a smoke section "Cache (Redis)"; a `redis` service in the CI `test` job with `REDIS_URL_TEST: redis://localhost:6379/1`.

- [ ] **Step 1:** Add the panels (copy an existing panel's JSON shape); the file must stay valid JSON (`python3 -m json.tool`).
- [ ] **Step 2:** In `smoke.sh` add the section: Redis answers `PING`; two identical `GET /api/v1/products?pageSize=2` calls make `cache_requests_total{result="hit"}` rise (read the api's `/metrics` with the existing `svc_node` helper); the api still answers after `docker compose stop redis` and the stack is restored after.
- [ ] **Step 3:** Add the CI Redis service (`redis:7-alpine`, health check `redis-cli ping`) and the env var.
- [ ] **Step 4: Verify:** `docker compose --profile observability up -d --build --wait && scripts/smoke.sh` ends with `All checks passed`; the Grafana API lists the two new panel titles in dashboard `cambo-services`.
- [ ] **Step 5:** Update `docs/observability.md` (new metric row and panel). Commit `feat(observability): cache hit ratio panel and Redis smoke checks`.

---

### Task 8: Docs and final check

**Files:**
- Modify: `README.md`, `docs/architecture.md`, `docs/project-report.md`

- [ ] **Step 1:** README: add Redis to the stack and settings; `docs/architecture.md`: add Redis (used by the api only) to the mermaid diagram and a "Failure behaviour" row: Redis down means slower reads from PostgreSQL and rate limits not enforced, nothing lost; `docs/project-report.md`: add Redis to the stack and observability text and change the "scaling out would need Redis" lesson to say the limiter is now shared and only the live-update stream still ties the api to one instance. Check no text still says the limiter is in-memory only.
- [ ] **Step 2: Whole-branch check:** `npm run lint`, `npm run typecheck`, `npm test --workspace api` all pass; `git diff main --stat` shows no change to the report service or `package-lock.json` beyond the two new packages.
- [ ] **Step 3:** Commit `docs: describe the Redis cache`. Report the branch, the commits and the checks to the user; do not merge or deploy.
