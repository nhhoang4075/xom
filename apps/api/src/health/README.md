# Health feature

Purpose: a public liveness check for the API.

## Files

| File | Responsibility |
| --- | --- |
| `health.controller.ts` | `GET /v1/health` (public). Answers `{ ok: true, version }`. |
| `health.module.ts` | Lists the controller. |

## Notes

- `version` comes from `APP_VERSION` (default `dev`), read once in `config/config.ts`.
- The response passes through `ResponseContractInterceptor`, so extra fields are removed.
- The rate limiter skips the health and JWKS endpoints (`/health` and `/.well-known/jwks.json` in the contract's relative paths).

## Testing

`test/api.test.ts` ("health is public") and `test/shared/response-contract.interceptor.test.ts`, which uses this route as its example.
