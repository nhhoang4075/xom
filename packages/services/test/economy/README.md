# Economy tests

Purpose: suites for `src/economy/`. The rules are in `src/economy/README.md`.

## Files

| File | Database | What it covers |
| --- | --- | --- |
| `fund.test.ts` | Postgres, suffix `economy_fund` | `getFund`, `listFundLedger`, `contributeToFund`: empty fund read without creating wallet, level thresholds, parallel idempotency, insufficient funds, guest restrictions, cursor pagination. |
| `purchase.test.ts` | Postgres, suffix `economy_purchase` | `purchaseSpaceItem`: locking, idempotency, storage, overdraw, and concurrent purchases of the same item from one fund. |
| `rewards.test.ts` | Postgres, suffix `economy_rewards` | `grantReward`: the split from `spec/02` §3.4 (`floor((20x + 50) / 100)` to the fund, XP = `x`), the three idempotency keys, a reward with no space, replay and concurrent calls with one key. |
| `reward-engine.test.ts` | Postgres, suffix `economy_reward_engine` | `applyCappedReward`, `closeEndedGatherings` and `rewardCollabContribution`: per-reason limits, daily caps, new accounts, BusEvent emission, guest exclusion, dip tolerance, 1/gathering collab limit. |

## Notes

- Balances are read as `user:coin`, `user:xp` and `space:coin`, to compare the expected and the stored values.

## Testing

`bun test packages/services/test/economy`, or `bun run check`.
