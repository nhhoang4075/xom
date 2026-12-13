# Use cases

Purpose: the use cases of Xóm: auth, economy, media, notifications, social, spaces, users and the world's database reads and writes. Each use case takes its dependencies as parameters (`Deps` or a `Pick` of it), so no global state is used and tests can swap every port.

## Files

| File | What it holds |
| --- | --- |
| `index.ts` | Re-exports every folder below. Apps import from `@xom/services`. |
| `auth/` | Sign-in and sessions. See `auth/README.md`. |
| `economy/` | Wallets, ledger, rewards and space purchases. See `economy/README.md`. |
| `media/` | Signing the MediaToken and the REST fallback, and the world side of the zone recordings. See `media/README.md`. |
| `notifications/` | Notification creation from chat mentions and space events, plus unread counts for realtime delivery. See `notifications/README.md`. |
| `notifications/` | Browser push subscriptions, notification creation from chat mentions and unread counts for realtime delivery. See `notifications/README.md`. |
| `shared/` | Errors, config and dependencies, cursors, idempotency and hashing. See `shared/README.md`. |
| `social/` | Feed and follows. See `social/README.md`. |
| `spaces/` | Spaces, members and invites. See `spaces/README.md`. |
| `users/` | Profile and settings. See `users/README.md`. |
| `world/` | The database side of the world server. See `world/README.md`. |

## Notes

- Use cases do not import an SDK, a framework or `@nestjs/*`. The database goes through `@xom/db`, the ports through `Deps`.
