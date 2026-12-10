# Economy API

Purpose: HTTP routes for space fund queries, the public fund ledger and member Xu contributions (`spec/05` §8, F-ECO-03, F-ECO-06).

## Files

| File | Responsibility |
| --- | --- |
| `economy.controller.ts` | `EconomyController`: `GET /spaces/:spaceId/fund` (`getFund`), `GET /spaces/:spaceId/ledger` (`listFundLedger`) and `POST /spaces/:spaceId/fund/contributions` (`contributeToFund`, idempotent via `IdempotencyInterceptor` + ledger key). |
| `economy.module.ts` | `EconomyModule`: registers `EconomyController`. |
