# Railway deployment

The Xóm Railway project uses the infrastructure definition in `railway.ts` (`partial = "xom"`). PostgreSQL and Redis are Railway templates managed in the dashboard, outside that file.

## Services

| Service | Dockerfile | Role | Health check | Domain |
|---|---|---|---|---|
| `web` | `apps/web/Dockerfile` | Next.js web app | `/health` | `xom.nguyenhuyhoang.work` |
| `api` | `apps/api/Dockerfile` | NestJS REST API; migrates and seeds the item catalog before deploy | `/v1/health` | `xom-api.nguyenhuyhoang.work` |
| `world` | `apps/world/Dockerfile` | Bun WebSocket server and space simulation | `/health` | `xom-rt.nguyenhuyhoang.work` (WebSocket at `/ws`) |
| `collab` | `apps/collab/Dockerfile` | Hocuspocus server for whiteboards and notes | `/health` | `xom-collab.nguyenhuyhoang.work` (WebSocket) |
| `worker` | `apps/worker/Dockerfile` | EventBus consumer and BullMQ job worker, including file and recording cleanup | none; no HTTP listener | — |
| `Postgres`, `Redis` | Railway templates | Private-network database and cache services | | |

The four HTTP services listen on port 8080. Their build context is the repository root; health checks time out after 120 seconds, and restart policy allows up to 10 retries. The worker has no port or HTTP health check and also restarts after failure up to 10 times. Each service has one replica in `asia-southeast1-eqsg3a`.

## Release policy

Staging deploys `main` after CI. Production deploys `v*` tags through GitHub Actions and Railway, as specified in section 7 of `spec/03-architecture.md`. Use the approved release path; do not run `railway up`.

## Database readiness

The API pre-deploy command runs `packages/db/src/migrate.ts` and then `packages/db/src/seed/items.ts`. World and Worker wait for the latest migration in their own image before starting. Collab does not wait for migration readiness.

During a rolling deploy, a database can contain a newer compatible migration as long as the service's required migration is committed. An empty migration history, a missing or rolled-back required migration, or temporary PostgreSQL unavailability keeps World and Worker waiting. Waiting does not consume reward delivery attempts. If readiness exceeds World's health-check timeout, Railway keeps the prior healthy deployment active.

## Sleeping

Web, API, World and Collab set `sleepApplication: true`. They sleep after a period without outbound traffic and wake on the next inbound request; the first request after sleep waits for startup. Worker sets `sleepApplication: false` because it has no inbound route to wake it and must keep consuming events and jobs while idle. World and Collab use blocking sleep while the EventBus is idle.

## Variables

The public origins and service ports are declared in `railway.ts`. API, World, Collab and Web listen on port 8080.

- `api`: `API_PORT`, `DATABASE_URL`, `EVENT_BUS=redis`, `RATE_LIMITER=redis`, `JOB_QUEUE=bullmq`, `REDIS_URL`, `WEB_ORIGIN`, `WORLD_URL`, `API_ORIGIN`, `COLLAB_INTERNAL_URL`, `TRUST_CF_CONNECTING_IP=false`.
- `world`: `WORLD_PORT`, `WORLD_INSTANCE=world-1`, `DATABASE_URL`, `EVENT_BUS=redis`, `REDIS_URL`, `WEB_ORIGIN`.
- `collab`: `COLLAB_PORT`, `COLLAB_INSTANCE=collab-1`, `COLLAB_JWKS_URL`, `DATABASE_URL`, `EVENT_BUS=redis`, `REDIS_URL`, `COLLAB_INTERNAL_SECRET`.
- `worker`: `DATABASE_URL`, `EVENT_BUS=redis`, `JOB_QUEUE=bullmq`, `REDIS_URL`, `APP_ENV=production` and `WORKER_CONSUMER=worker-1`. The worker uses the private R2 ObjectStore for file and recording cleanup, so it needs `OBJECT_STORE=r2`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET`.
- `web`: `WEB_PORT`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_COLLAB_URL`, `NEXT_PUBLIC_GOOGLE_LOGIN=off`, `NEXT_PUBLIC_FILES_URL` and `NEXT_PUBLIC_ASSETS_URL`.

`WORKER_CONSUMER` defaults to `worker-1` in code and is set explicitly here. `COLLAB_INTERNAL_URL` is API's private address for Collab's internal BoardPage connection, copy and delete operations. `TRUST_CF_CONNECTING_IP` can be enabled only when the Railway origin is reachable exclusively through Cloudflare; otherwise the header can be spoofed and bypass IP rate limits. Google login stays disabled until its provider is configured.

The worker starts file cleanup at startup and schedules it hourly in production. It deletes eligible R2 objects before removing their rows, following section 6 of `spec/06-data.md`. Recording cleanup also uses the private R2 ObjectStore. The worker does not use LiveKit.

`DATABASE_URL` points to database `xom_dev` on the private Postgres service. Create that database in the Postgres service; the API pre-deploy command runs its migrations and item seed. `REDIS_URL` references the private Redis service.

Values passed to `preserve()` in `railway.ts` are set in Railway and kept across config applies:

- `api`: `APP_ENV`, `APP_VERSION`, `ACCESS_TOKEN_KEYS`, `ACCESS_TOKEN_CURRENT_KID`, `REFRESH_TOKEN_SECRET`, `CURSOR_SECRET`, `IDENTITY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `COLLAB_INTERNAL_SECRET`, `MAILER`, `RESEND_API_KEY`, `MAIL_FROM`, `TURNSTILE_SECRET_KEY`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `OBJECT_STORE`, `OBJECT_STORE_SECRET`, `OBJECT_STORE_DIR`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET`.
- `world`: `APP_ENV`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `OBJECT_STORE`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET`. The recorder uses the same private bucket as API.
- `collab`: `APP_ENV` and `COLLAB_INTERNAL_SECRET`. API and Collab use the same internal secret.
- `web`: `NEXT_PUBLIC_FILES_URL` and `NEXT_PUBLIC_ASSETS_URL`.

`R2_BUCKET` is the private bucket for user uploads and recordings. Keep it separate from the public asset bucket `R2_ASSETS_BUCKET`.

`NEXT_PUBLIC_*` values are baked into the Web bundle at build time. The Web Dockerfile declares them as build arguments, so changing one requires a new Web build.

## Provisioning a Railway project

1. Create a Railway project, add PostgreSQL and Redis templates, and keep the service names `Postgres` and `Redis`. Create database `xom_dev`, then link the repository with `railway link`.
2. Run `railway config plan` to review infrastructure changes, then `railway config apply`.
3. Set the preserved values and the worker's required private R2 settings in Railway.
4. Add the custom domains above and configure the CNAME and TXT records provided by Railway at the DNS provider.

Use `bunx tsc --noEmit -p .railway/tsconfig.json` to type-check `railway.ts`.
