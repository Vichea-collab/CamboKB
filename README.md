# Cambo Keyboard Supply

A mobile-first online shop for mechanical keyboards, mice, mousepads and desk accessories in Cambodia. Customers sign in through Telegram, place orders with KHQR or eligible cash on delivery, and receive order updates in Telegram. Staff manage the catalogue, inventory, orders, promotions, invoices and sales reports at `/admin`.

[Live store](https://cambokbsupply.luchtithvichea.com) · [Telegram bot](https://t.me/Cambo_KB_Bot) · [GitHub Actions](https://github.com/Vichea-collab/CamboKB/actions) · [Container images](https://github.com/Vichea-collab?tab=packages)

## Quick start with Docker

Install Docker with Compose, clone the repository, and run from the repository root.

```bash
docker compose up --build --wait
```

Open [the local store on port 8080](http://localhost:8080). Compose starts the five application services, PostgreSQL and Redis. A fresh stack starts with an empty catalogue and Telegram integration off. To add products through the admin dashboard, [configure a development bot and promote a staff account](#telegram-and-checkout).

| Task                                                             | Command                                                    |
| ---------------------------------------------------------------- | ---------------------------------------------------------- |
| Follow service logs                                              | `docker compose logs -f`                                   |
| Stop the local stack                                             | `docker compose down`                                      |
| Start with local monitoring                                      | `docker compose --profile observability up --build --wait` |
| Run the full-stack smoke test against the local monitoring stack | `bash scripts/smoke.sh`                                    |

Local monitoring is available at [Grafana on port 3001](http://localhost:3001) (development login `admin` / `admin`) and [Prometheus on port 9090](http://localhost:9090). Set `WEB_PORT`, `DB_PORT`, `GRAFANA_PORT` or `PROMETHEUS_PORT` if a port is already in use. Use the smoke test on a development stack because it stops and restarts Redis and creates test events.

## Architecture

Nginx serves the React app and proxies `/api/*`, `/files/*` and `/telegram/webhook`. The four backend services each own a PostgreSQL database and communicate through authenticated internal REST endpoints. The API writes order and payment events to a transactional outbox before delivering them to reporting or notifications. [Architecture guide](docs/architecture.md)

| Service                       | Responsibility                                                           | Development port |
| ----------------------------- | ------------------------------------------------------------------------ | ---------------- |
| [Web](web/)                   | React, Vite and Tailwind storefront and admin, served by nginx in Docker | 5173             |
| [API](api/)                   | Express and Prisma for accounts, catalogue, orders, payments and admin   | 4000             |
| [File](file/)                 | WebP image processing, asset metadata and local or S3-compatible storage | 4100             |
| [Report](report/)             | Order snapshots, sales reports, CSV exports and invoice PDFs             | 4200             |
| [Notification](notification/) | Telegram webhooks, message queue, retries and admin order actions        | 4300             |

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
cp api/.env.example api/.env
cp file/.env.example file/.env
cp report/.env.example report/.env
cp notification/.env.example notification/.env
cp web/.env.example web/.env.local
```

Use your own PostgreSQL instance or start the bundled database with `docker compose up -d --wait db`. The bundled database uses `cambo:cambo`, while the templates use `postgres:postgres`. Match the database URLs (including the test URLs) to your local credentials and port. Create `cambo_supply` yourself if you use your own PostgreSQL instance. The dev script creates the other three service databases if `psql` is available and the database user can create them.

Set `TELEGRAM_MODE=off` in `notification/.env` to develop without a bot, or configure polling as shown below.

```bash
npx prisma generate --schema api/prisma/schema.prisma
npm run prisma:migrate -w api
npm run dev
```

Open [Vite on port 5173](http://localhost:5173). To start just Vite with an existing API, run `npm run dev -w web`. Vite proxies API and image requests to the local services by default.

## Telegram and checkout

- **Development bot.** Create a separate bot with [@BotFather](https://t.me/BotFather). For native development, set `TELEGRAM_MODE=polling` and `TELEGRAM_BOT_TOKEN` in `notification/.env`, `TELEGRAM_BOT_USERNAME` in `api/.env`, and `VITE_TELEGRAM_BOT_USERNAME` in `web/.env.local`. For Docker development, set the corresponding Compose variables (`TELEGRAM_MODE`, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_BOT_USERNAME`) in a gitignored root `.env`. Production uses a webhook and a derived `TELEGRAM_WEBAPP_KEY`. [Telegram login setup](docs/deployment.md#4b-telegram-login)
- **Staff access.** Create an account via Telegram first. For native development, run `npm run admin:promote -w api -- <phone>`. For local Docker, run `docker compose exec api node dist/promote-admin.js <phone>`. Set `TELEGRAM_ADMIN_CHAT_ID` for order alerts and staff action buttons.
- **Order updates.** Customers can use `/orders`, `/shop` and `/help` in the bot. Staff can confirm, pack, dispatch and complete an order from Telegram. The admin dashboard receives live order and payment updates through Server-Sent Events. When configuring a proxy, keep response buffering disabled for `/api/v1/admin/events`.
- **Shop settings.** Use **Admin → Settings** to manage contact details, warranty text and the store location used for Grab delivery pricing. Customers in Phnom Penh can share their delivery location through Telegram during checkout.
- **KHQR.** Set `BAKONG_ACCOUNT_ID` and `BAKONG_TOKEN` to enable KHQR in a supported environment. The API verifies the payment with Bakong before confirming the order. The default order hold is 10 minutes. An expired unpaid order releases its stock. Cash on delivery is available in eligible Phnom Penh checkout flows. [Payment configuration](api/.env.example)

## CI/CD and production

1. **GitHub Actions CI** runs on pushes to `main`, `v*` tags, pull requests and manual dispatch. After linting, type checking, workspace tests and the application build, it builds five container images and runs the Docker Compose smoke test in parallel. [CI workflow](.github/workflows/ci.yml)
2. **Image publication** uses GitHub Container Registry (GHCR) for the five application images. When GitHub Actions owns releases, it publishes commit tags such as `sha-<short-commit>`, plus `latest` on the default branch and version tags when applicable. Pull requests build images for verification. Docker Hub supplies upstream images such as PostgreSQL and Redis. [CI image configuration](.github/workflows/ci.yml)
3. **Deployment** runs automatically after CI passes on a push to `main` when `DEPLOY_ENABLED=true` and GitHub Actions owns releases. It sends the tested commit to DigitalOcean over SSH. The server pulls its images, backs up, starts the new version and checks the shop. If startup or verification fails, it attempts to restore the previous app version. Database migrations stay applied. [Deploy workflow](.github/workflows/deploy.yml) · [Server deploy script](scripts/server-deploy.sh)
4. **Jenkins** runs checks on a Mac build agent by default. It can take over publication and deployment when `JENKINS_RELEASE_ENABLED=true` and a Jenkins run is started with `RELEASE` enabled. GitHub Actions continues running CI checks. [Jenkins guide](docs/jenkins.md)

The live shop runs on a DigitalOcean Droplet behind a Cloudflare Tunnel. The small-server Compose setup runs four service-owned databases on one PostgreSQL instance and uses Grafana Alloy to ship logs and metrics to Grafana Cloud. Product images can use a Docker volume or S3-compatible object storage. [Deployment and backups](docs/deployment.md)

## Tests and operations

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Backend tests use dedicated PostgreSQL databases. CI also runs the Redis integration tests against a real Redis instance. See the workflow for the test database and Redis environment variables. [CI test configuration](.github/workflows/ci.yml)

| Task                                                                            | Command                                           |
| ------------------------------------------------------------------------------- | ------------------------------------------------- |
| Run frontend tests                                                              | `npm test -w web`                                 |
| Run the browser smoke tests against a seeded local stack                        | `npm run e2e -w web`                              |
| Import the live catalogue into a local database, replacing local catalogue data | `npm run db:sync-live`                            |
| Recover an account by unlinking its Telegram account                            | `npm run admin:unlink-telegram -w api -- <phone>` |
| Queue all order snapshots to rebuild the report database                        | `npm run events -w api -- backfill`               |
| Requeue failed service events after correcting the cause                        | `npm run events -w api -- retry-failed`           |

## More documentation

- [Architecture and domain events](docs/architecture.md)
- [Production setup, releases and backups](docs/deployment.md)
- [Metrics, logs and dashboards](docs/observability.md)
- [Jenkins controller, agent and releases](docs/jenkins.md)
- [Telegram authentication design](docs/telegram-login-design.md)
