# Railway deployment

Purpose: the Railway infrastructure of Xóm written as code in `railway.ts` (Railway IaC, `partial = "xom"`, so only the resources listed there are owned by the file). Deploys come from GitHub auto-deploy on `main` (`checkSuites: false`); never use `railway up`.

## Services

| Service | Dockerfile | Role | Health check | Domain |
| --- | --- | --- | --- | --- |
| `web` | `apps/web/Dockerfile` | Next.js (`next start` on `WEB_PORT`) | `/health` | `xom.nguyenhuyhoang.work` |
| `api` | `apps/api/Dockerfile` | NestJS REST; pre-deploy command: migrate, then seed the item catalog | `/v1/health` | `xom-api.nguyenhuyhoang.work` |
| `world` | `apps/world/Dockerfile` | Bun WebSocket server | `/health` | `xom-rt.nguyenhuyhoang.work` (`wss://.../ws`) |
| `collab` | `apps/collab/Dockerfile` | Hocuspocus server for whiteboards | `/health` | `xom-collab.nguyenhuyhoang.work` (`wss://`) |
| `worker` | `apps/worker/Dockerfile` | EventBus consumer and job worker | none (no HTTP listener; always running) | — |
| `Postgres`, `Redis` | Railway templates | created in the dashboard, outside this file | | private network |

The `api`, `world`, `collab` and `web` services listen on port 8080 (`API_PORT`, `WORLD_PORT`, `COLLAB_PORT`, `WEB_PORT`). The build context is the repository root. These HTTP services have a health check timeout of 120 seconds and restart on failure up to 10 times. The worker has no port or HTTP health check and restarts on failure up to 10 times.


## Database schema readiness

GitHub auto-deploys the API, World and worker independently. The API pre-deploy command runs migrations and seeds the catalog. World waits for the latest migration shipped with its image to commit before serving `/health` or accepting WebSocket connections. The worker checks its own image's latest migration before subscribing to BusEvents or starting jobs. Both images already copy `packages/db/drizzle`, and both services read Drizzle's committed migration history. Newer committed migrations can coexist with the required entry during rolling deployment. Waiting consumes no reward delivery attempts. If the delay exceeds World's health check timeout, Railway keeps the prior healthy deployment active. [Railway deployment ordering](https://docs.railway.com/deployments/deployment-actions#deployment-dependencies-startup-ordering) · [Railway health checks](https://docs.railway.com/deployments/healthchecks#healthcheck-timeout)

Migration `0030` commits the fund backfill and its schema changes together. The first updated World snapshot reads the committed fund level. The owner-approved exception for a missed live level-up notification during the first mixed-version rollout still applies. [Owner decision](https://github.com/nhhoang4075/xom/pull/353#issuecomment-7675492422)

Readiness matches the journal timestamp and SQL hash, allowing LF and CRLF checkouts of the same SQL. The history entry is committed in the same transaction as the migration. An empty history or a rolled-back migration keeps the service waiting, as does a temporary loss of PostgreSQL connectivity.

## Sleeping

The `api`, `world`, `collab` and `web` services set `deploy.sleepApplication: true` (serverless). They sleep after a period without outbound traffic and wake on the next request. The first request after sleep waits for the container start. The worker sets `deploy.sleepApplication: false`: it has no inbound HTTP route to wake it and must keep consuming events and jobs while idle.

## Variables

Written in `railway.ts`:

- `api`: `API_PORT`, `DATABASE_URL`, `EVENT_BUS=redis`, `RATE_LIMITER=redis`, `JOB_QUEUE=bullmq`, `REDIS_URL`, `WEB_ORIGIN`, `WORLD_URL`, `API_ORIGIN`, `COLLAB_INTERNAL_URL` (`http://${{collab.RAILWAY_PRIVATE_DOMAIN}}:8080`, the private address of collab: api asks it how many people have a whiteboard page open and to copy or delete a drawing; no other service in this file refers to a private domain of a service other than Postgres, so this reference is new and worth checking on the first apply), `TRUST_CF_CONNECTING_IP=false`. It may only be turned on when the Railway origin is reachable only through Cloudflare; otherwise the header can be spoofed and the rate limiter bypassed.
- `world`: `WORLD_PORT`, `WORLD_INSTANCE=world-1`, `DATABASE_URL`, `EVENT_BUS=redis`, `REDIS_URL`, `WEB_ORIGIN`.
- `collab`: `COLLAB_PORT`, `COLLAB_INSTANCE=collab-1`, `COLLAB_JWKS_URL`, `DATABASE_URL`, `EVENT_BUS=redis`, `REDIS_URL`.
- `worker`: `DATABASE_URL`, `EVENT_BUS=redis`, `JOB_QUEUE=bullmq`, `REDIS_URL`, `APP_ENV=production`, `WORKER_CONSUMER=worker-1`.
- `web`: `WEB_PORT`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_COLLAB_URL`, `NEXT_PUBLIC_GOOGLE_LOGIN=off` (the Google button is disabled until Google login is set up).

`worker` requires `DATABASE_URL`; `EVENT_BUS=redis` and `JOB_QUEUE=bullmq` use `REDIS_URL`. `WORKER_CONSUMER` defaults to `worker-1` in code and is set explicitly here. The current worker runtime builds no LiveKit or R2 adapter, so it needs no LiveKit or R2 variables.

The current worker does not start the R2 file cleanup jobs described in `spec/06-data.md` §6, so deploying it does not enable that file lifecycle cleanup.

`DATABASE_URL` points at the database `xom_dev` of the shared Postgres service over the private network: `postgresql://${{Postgres.PGUSER}}:${{Postgres.PGPASSWORD}}@${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/xom_dev`. The database `xom_dev` is created by hand in the Postgres service (`CREATE DATABASE xom_dev`); the `api` pre-deploy command migrates and seeds it. `REDIS_URL` is `${{Redis.REDIS_URL}}`.

Kept by Railway with `preserve()` (set once in the dashboard, apply never overwrites them):

- `api`: `APP_ENV`, `APP_VERSION`, `ACCESS_TOKEN_KEYS`, `ACCESS_TOKEN_CURRENT_KID`, `REFRESH_TOKEN_SECRET`, `CURSOR_SECRET`, `IDENTITY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `COLLAB_INTERNAL_SECRET` (the same value as on `collab`, chosen by the project owner; without it, or without `COLLAB_INTERNAL_URL`, api counts every whiteboard page as in use and collab refuses every internal call), `MAILER`, `RESEND_API_KEY`, `MAIL_FROM`, `TURNSTILE_SECRET_KEY`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `OBJECT_STORE`, `OBJECT_STORE_SECRET`, `OBJECT_STORE_DIR`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` (the private bucket for user uploads; keep it different from the public assets bucket).
- `world`: `APP_ENV`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and for the recorder `OBJECT_STORE` (`r2`), `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` (the same private bucket as `api`). Without them world does not start.
- `collab`: `APP_ENV`, `COLLAB_INTERNAL_SECRET`.
- `web`: `NEXT_PUBLIC_FILES_URL`.

`NEXT_PUBLIC_*` values are baked into the bundle at build time. The web Dockerfile declares them as `ARG`, which is the only way Railway passes service variables to a Dockerfile build, so changing one needs a new build of `web`.

## First deployment

1. Create the project in the dashboard, add the PostgreSQL and Redis templates and keep the service names `Postgres` and `Redis`. Create the database `xom_dev` in Postgres. Run `railway link` in the repository.
2. `railway config plan`, then `railway config apply`.
3. Set the preserved variables on `api`, `world`, `collab` and `web` in the dashboard.
4. Add the custom domains above to the services and the DNS records Railway shows (CNAME and TXT verification) at the DNS provider.

`railway config plan` shows the changes without applying them. `bunx tsc --noEmit -p .railway/tsconfig.json` type-checks the file. The file has not been planned against a real Railway project yet.
