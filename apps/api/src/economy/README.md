# Economy API

Purpose: HTTP routes for space fund queries, the fund ledger for members and member Xu contributions (`spec/05` §8, F-ECO-03, F-ECO-06).

## Files

| File | Responsibility |
| --- | --- |
| `economy.controller.ts` | `EconomyController`: `GET /spaces/:spaceId/fund` (`getFund`), `GET /spaces/:spaceId/ledger` (`listFundLedger`) and `POST /spaces/:spaceId/fund/contributions` (`contributeToFund`, idempotent via `IdempotencyInterceptor` + ledger key). |
| `economy.module.ts` | `EconomyModule`: registers `EconomyController`. |

The contribution's HTTP reservation binds the key to the operation, target space and body. The personal debit records the target space and amount for permanent replay checks after the HTTP reservation expires.
