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

## Notes

- Unlike `apps/api` and `apps/world`, the worker has no origin or port settings: it serves no HTTP.
- `loadConfig` only checks that `DATABASE_URL` is set. The `APP_ENV` rule comes from `appEnv` in `@xom/adapters`: an unset value is `production`, so the safe defaults apply when it is missing.
