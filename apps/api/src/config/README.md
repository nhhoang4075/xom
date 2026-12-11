# API config and DI wiring

Purpose: read and check the API's environment once, and turn the runtime dependencies into Nest providers, one token per port.

## Files

| File | Responsibility |
| --- | --- |
| `config.ts` | `ApiConfig` and `loadConfig(env)`. Fails at startup on a bad value. |
| `tokens.ts` | The injection tokens (`Symbol`s): `DB`, `CLOCK`, `IDS`, `MAILER`, `HUMAN_CHECK`, `MEDIA`, `EVENT_BUS`, `IDENTITY`, `TOKEN_SIGNER`, `OBJECT_STORE`, `RATE_LIMITER`, `COLLAB` (`CollabGateway`), `SERVICE_CONFIG`, `CONFIG`. |
| `ports.module.ts` | `portsModule(config, deps)`: a global Nest module that gives each token its provider. |

## Variables (`config.ts`)

| Variable | Default | Meaning |
| --- | --- | --- |
| `APP_ENV` | `production` | `dev`, `test` or `production`; unset means `production`. |
| `DATABASE_URL` | required | PostgreSQL connection string. |
| `WEB_ORIGIN` | required | The one origin for CORS with credentials. Must be an absolute origin with no `*`, no path, no trailing slash; `https` in production. |
| `WORLD_URL` | required | WebSocket address of `apps/world` returned in connection tokens. Must be `ws:` or `wss:`; `wss:` in production. |
| `API_PORT` | `3001` | Port between 1 and 65535. |
| `APP_VERSION` | `dev` | Returned by `GET /v1/health`. |
| `TRUST_CF_CONNECTING_IP` | `false` | Trust `CF-Connecting-IP` for rate-limit IPs only when the request really came through Cloudflare. Any value other than `true`/`false` throws. |

`REFRESH_TOKEN_SECRET` and `CURSOR_SECRET` are read by `app.ts` through `requireSecret`, not by `loadConfig`.

## Notes

- `ports.module.ts` wraps the DB with `transactionAwareDb` (in `shared/`), so every handler's queries join the idempotency transaction when one is active.
- `ports.module.ts` accepts the whole `Deps` object so tests can pass fakes, then splits it into tokens.
