# Redis cache and shared rate limiter

Status: **draft, waiting for approval.** Date: 2026-11-24. Size: a small change (one new container, one small api module, a few hooks).

## Intent and why

Add Redis to Cambo Keyboard Supply. The user asked for "a cache with Redis" and picked approach B below. They did not name a slowness problem, so the reasons are the project's own: Redis becomes a real, monitored part of the DevOps project (container, health check, metrics, dashboard), the heaviest public read (the fuzzy product search) stops hitting PostgreSQL on every request, and the in-memory rate limiter stops being tied to a single api process.

## Goals

1. A Redis container in both Compose files, private network only.
2. The api caches the public catalogue reads: `GET /categories`, `GET /banners`, `GET /products` (the list, including search and filters).
3. The cache is cleared when the data changes: any admin write to products, categories or banners, and any order action that changes stock (place, cancel, restock).
4. The rate limiters (login, claim, checkout, KHQR) keep their counters in Redis when it is available.
5. Cache hits, misses and errors are Prometheus counters, with a hit-ratio panel in the Grafana "services" dashboard.
6. Docs, tests, CI and `scripts/smoke.sh` cover it.

## Non-goals

- Moving the admin live-update stream (SSE) to Redis pub/sub. That is approach C, for running several api copies; not needed now.
- Caching product detail, `by-ids` (wishlist), anything per user, or any other service's data.
- A Redis exporter, Sentinel, clustering or persistence.
- Changing the live production stack. The change ships as code and Compose files; recreating the production containers and adding a password to `.env.production` is a separate step the owner does or approves.

## Anti-goals (a failure even if it "works")

- **Never oversell or mis-price.** Checkout, quoting and stock checks read PostgreSQL only, never the cache.
- **Redis down must not break the shop.** Cache reads fall back to PostgreSQL; the rate limiter lets requests through (and logs a warning) instead of returning errors.
- **No private data in the cache.** Only the public, identical-for-everyone responses above.

## Constraints from the project

- Services keep their own databases; Redis is used by the **api only** and is a cache, not a store of record.
- Existing HTTP caching (`Cache-Control: public, max-age=15, stale-while-revalidate=60`) stays; Redis sits behind it.
- Local dev, tests and the CI `test` job must work with `REDIS_URL` unset (cache off, in-memory limiter, as today).
- One git branch (`feat/redis-cache`). A separate branch, `small-server` (own worktree `~/Desktop/project/CamboKB-small-server`), prepares a 1 GB Droplet setup. It touches `docker/report.Dockerfile`, the report service, `package-lock.json`, and adds `docker-compose.small.yml`; it does **not** touch `docker-compose.yml`, `docker-compose.prod.yml` or `api/src`. This change must not touch the report service. Both branches change `package-lock.json`, so after the first one merges the other re-runs `npm install` to resolve it.
- The server may be a 1 GB machine, so Redis memory is a setting, not a constant, and the api must work with Redis absent (already a goal below).

## Approaches considered

| | What | Verdict |
|---|---|---|
| A | Catalogue cache only | Works, but leaves the limiter's "scaling needs Redis" caveat. |
| **B** | **A + rate limiter on Redis** | **Picked by the user.** Small, testable, makes Redis a visible component. |
| C | B + admin live updates through Redis pub/sub | Needed only for several api copies; changes the most. Left for later. |

## Design

- **Container.** `redis:7-alpine` with `--maxmemory ${REDIS_MAXMEMORY:-64mb} --maxmemory-policy allkeys-lru --save "" --appendonly no` (a cache: eviction is fine, nothing is saved to disk). `docker-compose.small.yml` (other branch) can set a lower `REDIS_MAXMEMORY`, for example 32mb, without editing this file. Health check `redis-cli ping`. No published port. Production requires a password (`REDIS_PASSWORD`, added to `.env.production.example`); the local stack runs without one on the private network.
- **Config.** `REDIS_URL` (optional) in the api's zod config. Unset means: no cache, memory limiter, exactly today's behaviour.
- **Client.** `ioredis`, set to fail fast (no offline queue, one retry, ~100 ms command timeout) so a dead Redis costs the request almost nothing.
- **Cache helper** (`api/src/lib/cache.ts`): `cached(key, ttlSeconds, loader)`. JSON values, TTL 30 s. Keys carry a version number (`catalog:v<N>:...`). Clearing the catalogue is one `INCR` of that version, so no key scanning is needed; old keys expire by themselves or are evicted.
- **Where it is used.** The three public catalogue routes. The product-list key is built from the validated query (search words, category, price range, page, page size).
- **Where it is cleared.** After a successful admin write to the products, categories or banners routers (one small hook, not edited per route), and after the order code that takes or returns stock commits (`orders.ts` place and cancel/restock, the status change that gives stock back).
- **Rate limiter.** `limiter()` in `rate-limit.ts` uses `rate-limit-redis` as its store when Redis is configured, with `passOnStoreError: true`. The limits and messages do not change.
- **Metrics.** `cache_requests_total{cache="catalog",result="hit|miss|error"}` added next to the existing business counters; a "Cache hit ratio" panel in `observability/grafana/dashboards/services.json`.
- **Readiness.** The api's `/readyz` does not include Redis (it is optional by design).
- **Tests.** Unit tests for the cache helper with an in-memory fake store (hit, miss, TTL, version bump, error falls back to the loader). One integration test against real Redis, run when `REDIS_URL_TEST` is set; the CI `test` job gets a `redis` service and sets it. Route tests check that an admin product edit and an order change stock are visible on the next list request. `scripts/smoke.sh` gains: Redis answers `PING`, and a second identical product request is a cache hit (visible in `/metrics`).
- **Docs.** README, `docs/architecture.md` (Redis box and the "Failure behaviour" row), `docs/observability.md`, `docs/deployment.md`, the comment in `rate-limit.ts`, and a line in `docs/project-report.md`. The Word report and the Canva diagram are updated only if asked.

## Left to the builder

Exact key names and hashing of the query, ioredis option values, the panel layout, the wording of log lines and docs.

## Open questions

None that change what gets built. Assumptions the user can correct: TTL of 30 seconds, Redis memory cap of 64 MB, no Redis password in the local stack.
