# Presence adapters

Purpose: implement `PresenceStore` for temporary per-space status.

## Files

| File | Adapter | Behavior |
| --- | --- | --- |
| `redis.ts` | `RedisPresenceStore` | Stores the user record in the `presence:{spaceId}` hash, refreshes the hash expiry to 90 seconds, and reads one user field (`HGET`) or several (`HMGET`), and deletes a user field. |
| `memory.ts` | `MemoryPresenceStore` | Mirrors per-space fields and 90-second expiry in memory for dev and test. |

## Testing

`bun test packages/adapters/test/presence-store.test.ts` checks status changes, expiry, hash fields, and environment selection.
