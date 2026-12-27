# Economy use cases

Purpose: the Xu (coin) and XP economy: wallets, the ledger, rewards for activity, purchases from a space fund, and the read-only reconciliation check. Only this folder writes `wallets` and `ledger_entries` (`spec/03` §5).

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `ledger.ts` | `Currency`, `WalletOwner`, `lockWallets`, `walletIdOf`, `post` | Internal: locks wallets and writes ledger rows. Not exported from the package index. |
| `fund-publication.ts` | `startFundPublication`, `publishWalletChanges`, `publishSpaceLevelChanges` | Publishes committed Fund changes and retries them after outages or restarts. |
| `space-level.ts` | `readSpaceLevel`, `readSpaceLevels` | Reads the current level from the reason-filtered total on the fund wallet. |
| `fund.ts` | `getFund`, `listFundLedger`, `contributeToFund`, `ContributeToFundInput` | Space fund summary (balance, total contributions, space level), member-only fund ledger with cursor pagination, and atomic member contributions to the fund (F-ECO-03, F-ECO-06). |
| `wallets.ts` | `ensureWallet`, `adjustWallet`, `AdjustWalletInput` | Creates wallets and makes manual adjustments. |
| `rewards.ts` | `grantReward`, `RewardInput`, `RewardResult` | Splits an activity reward between the user and the space fund, and grants XP. |
| `my-wallet.ts` | `getMyWallets`, `listMyLedger` | Read only, for `GET /me/wallets` and `GET /me/ledger` (F-ECO-01). `getMyWallets` returns Xu, XP, `userLevel` and `nextLevelXp` from `userLevel` and `xpForLevel` (core), and `todayEarnedCoins`: the positive Xu entries of the day (from 00:00 of today, up to but not including 00:00 of tomorrow) in the person's time zone (`UserSettings.timeZone`) whose reason counts toward the daily cap (`REWARD_RULES`), so it is the figure to compare with the cap. A person with no wallet yet has zeros; nothing is created by reading. `listMyLedger` lists the entries of the person's own wallets newest first on `(created_at, id)`, with an optional `currency` and a signed cursor of kind `ledger`. |
| `reward-engine.ts` | `applyCappedReward`, `dailyCapKey`, `weeklyCapKey` | Reserves the count and Xu allowance through the cap store. Grants Xu and XP through the ledger, then publishes recoverable `reward.granted` and `wallet.changed` effects. |
| `focus-rewards.ts` | `rewardFocusSession` | Credits a session's incremental daily focus reward from persisted work segments, using the existing cap and ledger. Counts earlier completed sessions across spaces regardless of later membership changes; guests are not paid. |
| `gathering-rewards.ts` | `closeEndedGatherings` | Detects gatherings from overlapping zone visits. Serializes persistence by zone, then resumes reward delivery from the stored gathering ID and members on retry. |
| `gathering-checks.ts` | `recordGatheringCheck`, `runGatheringCheck`, `dueGatheringChecks` | Keeps each exit check pending through restarts and partial rewards. Backs off after failures and marks the check terminal on completion or logged expiry. |
| `collab-rewards.ts` | `rewardGatheringContributions`, `rewardCollabContribution` | Counts committed whiteboard updates in the gathering's zone and time range, both at closure and when a late batch arrives. |
| `meetup-rewards.ts` | `rewardMeetup` | On `meetup.ended`, credits +5 Xu to each person who answered yes and came on time and +30 Xu to the host when at least 5 other people attended (spec/02 §3.1, §4.4). The occurrence in the key is the local start date in `meetups.timezone`. Limits use the day and week of the end. Only events with a zone reservation count; guests and people who left the xóm are not paid. |
| `purchase.ts` | `purchaseSpaceItem`, `PurchaseInput`, `PurchaseResult` | Buys a furniture item with the space fund and places it or stores it. |
| `vote.ts` | `purchaseForSpace`, `openVote`, `castBallot`, `getVote`, `listVotes`, `cancelVote`, `closeDueVotes` | Fund votes for items above 500 Xu (02 §3.9, F-ECO-05). A passed vote buys into storage with key `vote:{voteId}`; publishes `vote.opened` / `vote.closed`. |
| `space-item-edit.ts` | `moveSpaceItem`, `storeSpaceItem` | Moves an item (or takes it out of storage) and stores it, for bought items and the built-in recorder; publishes `item.moved` / `item.removed` (F-ECO-09). |
| `catalog.ts` | `listItems`, `getItem`, `listSpaceItems`, `listSpacePurchases` | Read-only catalog and space inventory/purchase history for F-ECO-04 (`GET /items`, `GET /items/:itemKey`, `GET /spaces/:spaceId/items`, `GET /spaces/:spaceId/purchases`). `listSpacePurchases` uses signed cursor kind `space_purchases` and denies guests (`space.view_ledger`). |
| `wearable-purchase.ts` | `purchaseWearable` | Buys a wearable style with the user's own `coin` wallet (F-ECO-07): one transaction locks the wallet, checks the ledger idempotency key after the lock (a replay returns the same `Purchase`), rejects an unknown or non-wearable item (`not_found`), a free or retired style and one already owned (`conflict`), then writes the ledger row (`purchase`, ref `user_item`) and the `user_items` row together. Publishes `wallet.changed` (no `spaceId`) after commit, not on a replay. |
| `errors.ts` | `InsufficientFundsError`, `NotForSaleError` | Economy errors. |
| `reconcile.ts` | `findUnbalancedWallets` | Read-only check: wallet balance against the sum of its ledger deltas. |

## Ledger rules

These rules apply to every write to `wallets` or `ledger_entries` (`spec/03`, `spec/06`):

1. One transaction per operation.
2. Lock every wallet the operation touches with `SELECT ... FOR UPDATE`, in ascending id order, so parallel operations never deadlock.
3. Check the idempotency key after the lock. A duplicate call waits at the lock, then sees the first call's row.
4. Write the ledger row and the new balance in the same transaction.

The unique index on `idempotency_key` and `CHECK (balance >= 0)` are the last guards.

## Wallets and currencies

- The fund wallet lock serializes level calculation and records any increase in the same transaction as the ledger credit. The worker publishes pending increases in wallet order. The API polls `wallet_changes` after commit. A manual contribution queues both wallet changes. A SpaceItem purchase queues the item event and the fund wallet change in `item_purchase_publications`. Older API replicas only consume `wallet_changes`. Each producer clears its pending record after Redis acknowledges a stable BusEvent ID. Replicas can poll the same pending work. The Redis EventBus atomically deduplicates those publication attempts by stable ID. API cleanup deletes by ledger entry ID, and worker cleanup removes the head only when its ledger entry ID still matches. Neither holds a wallet lock across publication.
- A currency is `coin` (Xu) or `xp`. A wallet belongs to one user or one space (the space fund).
- `lockWallets` locks in a fixed id order. `walletIdOf` throws if the wallet does not exist yet; call `ensureWallet` first.
- `post` applies a delta to a locked wallet and writes the ledger row. If the balance would go negative it throws `InsufficientFundsError`.
- `ensureWallet` is idempotent and works both inside and outside a transaction.
- `adjustWallet` is the manual tool (admin, seed, tests). It writes an `adjustment` row and follows the same locking and idempotency rules. A result below zero throws `InsufficientFundsError`.

## Rewards

- `grantReward` credits the user's coins, the fund share and the XP in one transaction. The split is `splitReward` from `@xom/core`: the fund gets 20 %, rounded half up (`spec/02` §3.4). Test formula: fund share = `floor((20x + 50) / 100)`, XP = `x`.
- Coins are capped before they reach this function, by the rules in `@xom/core`.
- `spaceId` null means no fund share (activity outside any space).
- Idempotency keys of the three rows are `${key}:user`, `${key}:fund` and `${key}:xp`. If they exist, the result is `replayed: true` and nothing is added again.
- `idempotencyKey` comes from the BusEvent, for example `focus:{focusSessionId}`.
- A gathering check stops admitting new rewards five days after the zone exit. Gathering and whiteboard rewards also use the gathering end as a five-day limit, so rediscovery cannot extend the reservation window. Retries after the deadline can finish a retained receipt or publish an existing ledger reward.

## Purchases

- `purchaseSpaceItem` buys a `furniture` item with the space fund and places it, or stores it when no placement is given, in one transaction.
- It locks the fund wallet, then checks `idempotencyKey` after the lock. The key is generated by the client once per click (`Idempotency-Key` header). A replay returns the stored result.
- `replayed: true` means the key was already processed; nothing was charged again.
- Item not for sale (missing, not furniture, no price or retired): `NotForSaleError`, code `NOT_FOR_SALE`.
- Fund too small: `InsufficientFundsError`, code `INSUFFICIENT_FUNDS`, with `balance` and `price`.

## Testing

- `test/economy/purchase.test.ts`: lock, idempotency, storage and overdraw. Concurrent purchases of a projector (300 each) from a fund of 400: exactly one succeeds.
- `test/economy/rewards.test.ts`: the split from `spec/02` §3.4 (2 gives 0 to the fund, 3 gives 1, 15 gives 3) and idempotency.
