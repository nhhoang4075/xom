# Reward cap store adapters

The reward cap store saves the outcome for each reward's idempotency key. A positive outcome increments the applicable reason counter and shared daily Xu counter in the same operation that saves the receipt. A zero outcome saves only the receipt. A retry reads that receipt and uses the original clipped amount.

Daily counters expire 48 hours after the first write. Each daily counter has a `cap:{userId}:{yyyymmdd}:{reason}:retained` copy which expires eight days after its first write. Both keys update in the same reservation. Once the primary key expires, late deliveries use the retained copy without recreating the primary. The `coins` counter uses the same arrangement. Weekly counters expire eight days after their first write.

The `cap:{idempotencyKey}:receipt` key stores the result for eight days, covering the EventBus's seven-day retention. PostgreSQL recovers a positive reward from its ledger entries and an examined zero reward from `reward_examinations` after cache loss or receipt expiry.

A reservation can carry an absolute deadline. At or after that deadline it returns `null` without changing counters or receipts. Redis checks server time inside the reservation script, including on receipt replays. The memory adapter uses its injected clock.

## Files

| File | Implements | Port |
| --- | --- | --- |
| `memory.ts` | `MemoryRewardCapStore` applies the reservation synchronously and uses `Clock` for expiry. | `RewardCapStore` (`@xom/core/ports/reward-cap-store`) |
| `redis.ts` | `RedisRewardCapStore` reads a snapshot and uses Lua to atomically write the receipt and update counters when the snapshot still matches. It rereads and recalculates after contention. | `RewardCapStore` |
