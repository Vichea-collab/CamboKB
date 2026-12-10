# Cambo Keyboard Supply

A mobile-first online shop for mechanical keyboards, mice, mousepads and desk accessories in Cambodia. Customers sign in through Telegram, place orders with KHQR or eligible cash on delivery, and receive order updates in Telegram. Staff manage the catalogue, inventory, orders, promotions, invoices and sales reports at `/admin`.

[Live store](https://cambokbsupply.luchtithvichea.com) · [Telegram bot](https://t.me/Cambo_KB_Bot) · [GitHub Actions](https://github.com/Vichea-collab/CamboKB/actions) · [Container images](https://github.com/Vichea-collab?tab=packages)

## Quick start with Docker

Install Docker with Compose, clone the repository, and run from the repository root.

```bash
docker compose up --build --wait
```

Compose starts the five application services, four PostgreSQL containers and Redis. A fresh stack starts with an empty catalogue and Telegram integration off. To add products through the admin dashboard, [configure a development bot and promote a staff account](#telegram-and-checkout). [Open the local store on port 8080](http://localhost:8080).

| Task                                                             | Command                                                    |
| ---------------------------------------------------------------- | ---------------------------------------------------------- |
| Follow service logs                                              | `docker compose logs -f`                                   |
| Stop the local stack and any monitoring services                 | `docker compose --profile observability down`              |
| Start with local monitoring                                      | `docker compose --profile observability up --build --wait` |
| Run the full-stack smoke test against the local monitoring stack | `bash infra/scripts/smoke.sh`                                    |

Grafana's default development login is `admin` / `admin`. Set `WEB_PORT`, `DB_PORT`, `GRAFANA_PORT` or `PROMETHEUS_PORT` if a port is already in use. Run the smoke test on a development stack with Telegram off because it restarts Redis and creates report and notification events. If you changed the ports or `GRAFANA_ADMIN_PASSWORD`, export those values in the shell before running the script. [Grafana on port 3001](http://localhost:3001) · [Prometheus on port 9090](http://localhost:9090)

## Architecture

Application services live in [`apps/`](apps/), shared libraries in [`packages/`](packages/), and Docker, Jenkins, monitoring and operational scripts in [`infra/`](infra/). The Compose files and `Jenkinsfile` are at the repository root.

Nginx serves the React app and proxies `/api/*`, `/files/*` and `/telegram/webhook`. The four backend services each own a PostgreSQL database and communicate through authenticated internal REST endpoints. The API writes order and payment events to a transactional outbox before delivering them to reporting or notifications. [Architecture guide](docs/architecture.md)

| Service                            | Responsibility                                                           | Native dev port |
| ---------------------------------- | ------------------------------------------------------------------------ | --------------- |
| [Web](apps/web/)                   | React, Vite and Tailwind storefront and admin, served by nginx in Docker | 5173            |
| [API](apps/api/)                   | Express and Prisma for accounts, catalogue, orders, payments and admin   | 4000            |
| [File](apps/file/)                 | WebP image processing, asset metadata and local or S3-compatible storage | 4100            |
| [Report](apps/report/)             | Order snapshots, sales reports, CSV exports and invoice PDFs             | 4200            |
| [Notification](apps/notification/) | Telegram webhooks, message queue, retries and admin order actions        | 4300            |

Redis caches the public catalogue for 30 seconds and shares rate-limit counters. PostgreSQL holds the application data. If Redis is unavailable, the API reads from PostgreSQL and falls back to in-process rate limits. [Redis and monitoring](docs/observability.md)

```mermaid
flowchart LR
    Client["Browser and Telegram"] --> Edge["Cloudflare Tunnel"]
    Edge --> Web["Web · nginx"]
    Web -->|/api| API["Shop API"]
    Web -->|/files| File["File service"]
    Web -->|/telegram/webhook| Notification["Notification service"]
    API -->|REST| File
    API -->|REST and order events| Report["Report service"]
    API -->|Order and payment events| Notification
    Notification -->|Account and order actions| API
    API --> Redis["Redis"]
```

## Development with hot reload

Use Node.js 22, npm, PostgreSQL 17 and the PostgreSQL client (`psql`). From a fresh checkout, copy the example env files.

```bash
npm ci
cp apps/api/.env.example apps/api/.env
cp apps/file/.env.example apps/file/.env
cp apps/report/.env.example apps/report/.env
cp apps/notification/.env.example apps/notification/.env
cp apps/web/.env.example apps/web/.env.local
```

Use your own PostgreSQL instance or start the bundled database with `docker compose up -d --wait db`. The Compose database uses `cambo` for both the username and password. The templates use `postgres` for both. Update each service's database URL to match your PostgreSQL credentials and port. With your own PostgreSQL instance, create `cambo_supply` before running migrations. The dev script creates the other three service databases when `psql` is on your `PATH` and the database role can create databases.

Set `TELEGRAM_MODE=off` in `apps/notification/.env` to develop without a bot, or configure polling as shown below.

```bash
npx prisma generate --schema apps/api/prisma/schema.prisma
npm run prisma:migrate -w @cambo/api
npm run dev
```

To start just Vite alongside running backend services, run `npm run dev -w @cambo/web`. Vite proxies API requests to port 4000 and `/files` requests to port 4100. [Open Vite on port 5173](http://localhost:5173).

## Telegram and checkout

- Create a separate development bot. For native development, set `TELEGRAM_MODE=polling` and `TELEGRAM_BOT_TOKEN` in `apps/notification/.env` and `TELEGRAM_BOT_USERNAME` in `apps/api/.env`. For Docker development, set all three variables in a gitignored root `.env`, then rerun `docker compose up --build --wait`. Use the bot username without `@`. [@BotFather](https://t.me/BotFather)
- Use **Continue with Telegram** on the local storefront to create an account. For native development, run `npm run admin:promote -w @cambo/api -- <phone>`. For local Docker, run `docker compose exec api node dist/promote-admin.js <phone>`. Sign in again to open `/admin`. Set `TELEGRAM_ADMIN_CHAT_ID` in the notification environment for staff alerts and order buttons.
- Production receives bot updates through a webhook. Automatic sign-in inside the Telegram Mini App requires an HTTPS storefront and a `TELEGRAM_WEBAPP_KEY` derived from the bot token. [Telegram login setup](docs/deployment.md#4b-telegram-login)
- Customers can use `/orders`, `/shop`, `/profile`, `/language` and `/help` in the bot. Staff can confirm, pack, dispatch and complete an order from Telegram. The admin dashboard receives live order and payment updates through Server-Sent Events. When configuring a proxy, keep response buffering disabled for `/api/v1/admin/events`.
- Use **Admin → Settings** to manage contact details, warranty text and the store location used for Grab delivery pricing. Customers can set a delivery pin with their current location or the checkout map.
- Set `BAKONG_ACCOUNT_ID` and `BAKONG_TOKEN` in the API environment to enable KHQR. The default local Compose file leaves KHQR disabled. The API verifies payment with Bakong before confirming the order. By default, an unpaid KHQR order expires after 10 minutes and releases its stock. Cash on delivery is available in Phnom Penh. [Payment configuration](apps/api/.env.example)

## CI/CD and production

1. **GitHub Actions CI** runs on pushes to `main`, `v*` tags, pull requests and manual dispatch. After linting, type checking, workspace tests, script tests and the application build, it builds five container images and runs the Docker Compose smoke test in parallel. [CI workflow](.github/workflows/ci.yml)
2. **Image publication** uses GitHub Container Registry (GHCR) for the five application images. When GitHub Actions owns releases, it publishes commit tags such as `sha-<short-commit>`, plus `latest` on the default branch and version tags when applicable. Pull requests build images for verification. Docker Hub supplies upstream images such as PostgreSQL and Redis. [CI image configuration](.github/workflows/ci.yml)
3. **Deployment** runs automatically after CI passes on a push to `main` when `DEPLOY_ENABLED=true` and GitHub Actions owns releases. It sends the tested commit to DigitalOcean over SSH. The server pulls its images, backs up, starts the new version and checks the shop. If startup or verification fails, it attempts to restore the previous app version. Database migrations stay applied. [Deploy workflow](.github/workflows/deploy.yml) · [Server deploy script](infra/scripts/server-deploy.sh)
4. **Jenkins** runs checks on an agent labelled `cambo-linux`. To hand releases over to Jenkins, set `JENKINS_RELEASE_ENABLED=true` in GitHub and start the Jenkins job with `RELEASE` enabled. GitHub Actions continues running CI checks. [Jenkins guide](docs/jenkins.md)

The live shop runs on a DigitalOcean Droplet behind a Cloudflare Tunnel. The small-server Compose setup runs four service-owned databases on one PostgreSQL instance and uses Grafana Alloy to ship logs and metrics to Grafana Cloud. Product images can use a Docker volume or S3-compatible object storage. [Deployment and backups](docs/deployment.md)

## Tests and operations

Use the development prerequisites above and generate the Prisma client before running these checks. The tests default to dedicated PostgreSQL databases on port 5432 using your operating system username. If your PostgreSQL connection differs, export `DATABASE_URL_TEST`, `FILE_DATABASE_URL_TEST`, `REPORT_DATABASE_URL_TEST`, `NOTIFICATION_DATABASE_URL_TEST` and `DATABASE_URL_TEST_KIT` with the appropriate test database URLs. The test setup can create those databases if the database role has permission. Set `REDIS_URL_TEST` to run the Redis integration tests as CI does. [CI test configuration](.github/workflows/ci.yml)

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

The existing Playwright checkout test uses the retired password login flow. Use `bash infra/scripts/smoke.sh` to verify the stack. Check Telegram sign-in and checkout manually with a development bot.

| Task                                                                 | Command                                                |
| -------------------------------------------------------------------- | ------------------------------------------------------ |
| Run frontend tests                                                   | `npm test -w @cambo/web`                                |
| Copy the catalogue from a locally accessible production Docker stack | `npm run db:sync-live`                                  |
| Recover an account by unlinking its Telegram account                 | `npm run admin:unlink-telegram -w @cambo/api -- <phone>` |
| Queue all order snapshots to rebuild the report database             | `npm run events -w @cambo/api -- backfill`               |
| Requeue failed service events after correcting the cause              | `npm run events -w @cambo/api -- retry-failed`           |

Run `db:sync-live` only with a disposable local database and uploads directory. It needs `psql`, a migrated local API database and access to the source database and file containers through Docker. It replaces the local catalogue and uploads and clears dependent records such as order items through `TRUNCATE ... CASCADE`. [Catalogue sync script](infra/scripts/sync-live.mjs)

## More documentation

- [Architecture and domain events](docs/architecture.md)
- [Production setup, releases and backups](docs/deployment.md)
- [Metrics, logs and dashboards](docs/observability.md)
- [Jenkins controller, agent and releases](docs/jenkins.md)
- [Telegram authentication design](docs/telegram-login-design.md)
