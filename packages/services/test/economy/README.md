# Economy tests

Purpose: suites for `src/economy/`. The rules are in `src/economy/README.md`.

## Files

| File | Database | What it covers |
| --- | --- | --- |
| `fund-publication.test.ts` | Postgres and Redis when configured | Rollback and lost-acknowledgement recovery, two Redis publishers competing on the same pending rows, and ordered level cleanup. |
| `space-level-bus-event-id.test.ts` | None | Stable UUIDv7 for a level transition, distinct from the matching wallet event. |
| `fund.test.ts` | Postgres, suffix `economy_fund` | `getFund`, `listFundLedger`, `contributeToFund`: empty fund read without creating wallet, level thresholds, parallel idempotency, insufficient funds, guest restrictions, cursor pagination. |
| `purchase.test.ts` | Postgres, suffix `economy_purchase` | `purchaseSpaceItem`: locking, idempotency, storage, overdraw, and concurrent purchases of the same item from one fund. |
| `wearable-purchase.test.ts` | Postgres, suffix `economy_wearable_purchase` | `purchaseWearable`: 50 Xu from 80 leaves 30 with one ledger row and one owned style, a replay charges nothing and publishes once, parallel purchases of two styles or of the same style charge once, `insufficient_funds` details, free, retired, unknown and furniture items change nothing, wallets still match the ledger. |
| `rewards.test.ts` | Postgres, suffix `economy_rewards` | `grantReward`: the split from `spec/02` §3.4 (`floor((20x + 50) / 100)` to the fund, XP = `x`), the three idempotency keys, a reward with no space, replay and concurrent calls with one key. |
| `meetup-rewards.test.ts` | Postgres, suffix `economy_meetup_rewards` | `rewardMeetup`: the on-time window with and without the attendance threshold, 5 attendees besides the host, 3/day and 2/week, keys and fund split, replay after a failure, zone reservation, guests and former members, the 5-day limit. |
| `reward-engine.test.ts` | Postgres, suffix `economy_reward_engine` | `applyCappedReward`, `closeEndedGatherings` and `rewardCollabContribution`: per-reason limits, daily caps, new accounts, BusEvent emission, guest exclusion, dip tolerance, 1/gathering collab limit. |

## Notes

- Balances are read as `user:coin`, `user:xp` and `space:coin`, to compare the expected and the stored values.

## Testing

`bun test packages/services/test/economy`, or `bun run check`.
