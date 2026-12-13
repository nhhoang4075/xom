# Worker config

Purpose: read the worker's environment variables once, at startup.

## Files

| File | Responsibility |
| --- | --- |
| `config.ts` | `WorkerConfig` and `loadConfig(env)`. |

## Variables

| Variable | Default | Meaning |
| --- | --- | --- |
| `APP_ENV` | `production` | Runtime environment: `dev`, `test` or `production`. Unset or empty means `production`; any other value throws. |
| `DATABASE_URL` | required | PostgreSQL connection string. A missing value throws `DATABASE_URL is required`. |
| `WORKER_CONSUMER` | `worker-1` | Consumer name inside group `worker`. Each running worker needs a unique name. |
| `OBJECT_STORE`, `OBJECT_STORE_SECRET`, `OBJECT_STORE_DIR`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | as in `apps/api` | Read by `createObjectStore` in `@xom/adapters` (not by `loadConfig`) so the file cleanup job can delete objects; use the same values as `api`. |

## Notes

- Unlike `apps/api` and `apps/world`, the worker has no origin or port settings: it serves no HTTP.
- `loadConfig` only checks that `DATABASE_URL` is set. The `APP_ENV` rule comes from `appEnv` in `@xom/adapters`: an unset value is `production`, so the safe defaults apply when it is missing.
