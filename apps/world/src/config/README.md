# World config

Purpose: read and check the environment variables of `apps/world` once, at startup. A bad value throws before the server listens.

## Files

| File | Responsibility |
| --- | --- |
| `config.ts` | `WorldConfig` and `loadConfig(env)`. Uses `appEnv` from `@xom/adapters`. |

## Variables

| Variable | Default | Meaning |
| --- | --- | --- |
| `APP_ENV` | `production` | Runtime environment: `dev`, `test` or `production`. Unset or empty means `production`; any other value throws. |
| `DATABASE_URL` | required | PostgreSQL connection string. |
| `WORLD_PORT` | `3002` | HTTP and WebSocket port. `0` lets the OS choose (tests). |
| `WEB_ORIGIN` | required | The only origin allowed to open the WebSocket (see below). |
| `WORLD_INSTANCE` | `world-1` | Instance name. It is the consumer name and the suffix of the event-bus group `world:<name>`, so every running instance needs its own name. |

## Rules

- `WEB_ORIGIN` must be one exact origin: an absolute URL with no `*`, no path and no trailing slash. In production it must be `https:`. The same rule is in `apps/api`. The origin is checked on every WebSocket upgrade to block cross-site WebSocket hijacking.
- `WORLD_PORT` must be an integer from 0 to 65535.
- `loadConfig` throws an `Error` (not an `AppError`); the process exits at boot.

## Testing

`test/world.test.ts` checks the valid cases (`APP_ENV=dev` with `http://localhost:3000`) and the rejected ones (`http://` in production, trailing slash, wildcard, missing `DATABASE_URL`).
