# API shared tests

Purpose: unit-level checks of the response contract interceptor and of the body limits, without a database.

## Files

| File | What it checks |
| --- | --- |
| `response-contract.interceptor.test.ts` | `ResponseContractInterceptor` with the contract's `GET /v1/health` response (`{ ok: true, version: string }`): valid data is returned with extra fields removed; a response that breaks the schema throws an `Error` that does not contain the data, which becomes a 500 `internal`; an endpoint without a response schema (204) passes through unchanged; a route outside the contract is refused. |
| `whiteboard-library-body-limit.test.ts` | A real Nest app with a fake database: `PUT /v1/spaces/:spaceId/whiteboard-library` answers 413 `payload_too_large` above 1 MiB and reads a body between 100 KB and 1 MiB (then 400 `validation_failed` for 201 items); another route keeps the 100 KB default. |

## Notes

- The test builds the interceptor and a fake `ExecutionContext` by hand; no Nest app is started.
