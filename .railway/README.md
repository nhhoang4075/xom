# Railway deployment

Purpose: the Railway infrastructure of Xóm written as code in `railway.ts` (Railway IaC, `partial = "xom"`, so only the resources listed there are owned by the file). Deploys come from GitHub auto-deploy on `main` (`checkSuites: false`); never use `railway up`.

## Services

| Service | Dockerfile | Role | Health check | Domain |
| --- | --- | --- | --- | --- |
| `web` | `apps/web/Dockerfile` | Next.js (`next start` on `WEB_PORT`) | `/health` | `xom.nguyenhuyhoang.work` |
| `api` | `apps/api/Dockerfile` | NestJS REST; pre-deploy command: migrate, then seed the item catalog | `/v1/health` | `xom-api.nguyenhuyhoang.work` |
| `world` | `apps/world/Dockerfile` | Bun WebSocket server | `/health` | `xom-rt.nguyenhuyhoang.work` (`wss://.../ws`) |
| `collab` | `apps/collab/Dockerfile` | Hocuspocus server for whiteboards | `/health` | `xom-collab.nguyenhuyhoang.work` (`wss://`) |
| `Postgres`, `Redis` | Railway templates | created in the dashboard, outside this file | | private network |

All three services listen on port 8080 (`API_PORT`, `WORLD_PORT`, `WEB_PORT`). The build context is the repository root. Each service has a health check timeout of 120 seconds so a cold start after sleeping is not killed, and restarts on failure up to 10 times.

## Why `worker` is not deployed

`apps/worker` is a consumer skeleton. It would never wake from sleep because nothing calls it over HTTP, so it is not deployed in this phase. Add a service and a Dockerfile when it does real work.

## Sleeping

Every service sets `deploy.sleepApplication: true` (serverless). A service sleeps after a period without outbound traffic and wakes on the next request. The first request after sleep waits for the container start.

## Variables

Written in `railway.ts`:

- `api`: `API_PORT`, `DATABASE_URL`, `EVENT_BUS=redis`, `RATE_LIMITER=redis`, `JOB_QUEUE=bullmq`, `REDIS_URL`, `WEB_ORIGIN`, `WORLD_URL`, `API_ORIGIN`, `COLLAB_INTERNAL_URL` (`http://${{collab.RAILWAY_PRIVATE_DOMAIN}}:8080`, the private address of collab: api asks it how many people have a whiteboard page open and to copy or delete a drawing; no other service in this file refers to a private domain of a service other than Postgres, so this reference is new and worth checking on the first apply), `TRUST_CF_CONNECTING_IP=false`. It may only be turned on when the Railway origin is reachable only through Cloudflare; otherwise the header can be spoofed and the rate limiter bypassed.
- `world`: `WORLD_PORT`, `WORLD_INSTANCE=world-1`, `DATABASE_URL`, `EVENT_BUS=redis`, `REDIS_URL`, `WEB_ORIGIN`.
- `collab`: `COLLAB_PORT`, `COLLAB_INSTANCE=collab-1`, `COLLAB_JWKS_URL`, `DATABASE_URL`, `EVENT_BUS=redis`, `REDIS_URL`.
- `web`: `WEB_PORT`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_COLLAB_URL`, `NEXT_PUBLIC_GOOGLE_LOGIN=off` (the Google button is disabled until Google login is set up).

`DATABASE_URL` points at the database `xom_dev` of the shared Postgres service over the private network: `postgresql://${{Postgres.PGUSER}}:${{Postgres.PGPASSWORD}}@${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/xom_dev`. The database `xom_dev` is created by hand in the Postgres service (`CREATE DATABASE xom_dev`); the `api` pre-deploy command migrates and seeds it. `REDIS_URL` is `${{Redis.REDIS_URL}}`.

Kept by Railway with `preserve()` (set once in the dashboard, apply never overwrites them):

- `api`: `APP_ENV`, `APP_VERSION`, `ACCESS_TOKEN_KEYS`, `ACCESS_TOKEN_CURRENT_KID`, `REFRESH_TOKEN_SECRET`, `CURSOR_SECRET`, `IDENTITY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `COLLAB_INTERNAL_SECRET` (the same value as on `collab`, chosen by the project owner; without it, or without `COLLAB_INTERNAL_URL`, api counts every whiteboard page as in use and collab refuses every internal call), `MAILER`, `RESEND_API_KEY`, `MAIL_FROM`, `TURNSTILE_SECRET_KEY`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `OBJECT_STORE`, `OBJECT_STORE_SECRET`, `OBJECT_STORE_DIR`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` (the private bucket for user uploads; keep it different from the public assets bucket).
- `world`: `APP_ENV`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`.
- `collab`: `APP_ENV`, `COLLAB_INTERNAL_SECRET`.
- `web`: `NEXT_PUBLIC_FILES_URL`.

`NEXT_PUBLIC_*` values are baked into the bundle at build time. The web Dockerfile declares them as `ARG`, which is the only way Railway passes service variables to a Dockerfile build, so changing one needs a new build of `web`.

## First deployment

1. Create the project in the dashboard, add the PostgreSQL and Redis templates and keep the service names `Postgres` and `Redis`. Create the database `xom_dev` in Postgres. Run `railway link` in the repository.
2. `railway config plan`, then `railway config apply`.
3. Set the preserved variables on `api`, `world`, `collab` and `web` in the dashboard.
4. Add the custom domains above to the services and the DNS records Railway shows (CNAME and TXT verification) at the DNS provider.

`railway config plan` shows the changes without applying them. `bunx tsc --noEmit -p .railway/tsconfig.json` type-checks the file. The file has not been planned against a real Railway project yet.
