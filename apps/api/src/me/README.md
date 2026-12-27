# Me feature

Purpose: endpoints for the signed-in person: profile, photo upload request, account settings, push subscriptions, the spaces they belong to, and the one-time connection token that opens the world WebSocket. Spec: `spec/05-api.md` §8 (me group), `spec/04-realtime.md` §2.

## Files

| File | Responsibility |
| --- | --- |
| `me.controller.ts` | All `/v1/me/*` routes, `POST /v1/connection-tokens`, and push subscription registration and removal. Every route requires a Bearer token (`user` level). |
| `me.module.ts` | Lists the controller. |

## Endpoints

| Route | Behaviour |
| --- | --- |
| `GET /v1/me` | The signed-in profile. |
| `PATCH /v1/me` | Partial profile edit (display name, handle, avatar and so on). |
| `PUT /v1/me/look` | Replaces the character look and publishes `look.changed`. |
| `POST /v1/me/purchases` | Buys a wearable style with personal Xu (`purchaseWearable`); Idempotency-Key required, the ledger key is `createUserPurchase:{userId}:{key}`; 201. |
| `POST /v1/me/photo-uploads` | Returns a signed upload URL for the avatar in the object store. |
| `POST /v1/me/post-photo-uploads` | Returns a signed upload URL for a post photo. |
| `GET /v1/me/settings` | Account settings, with defaults merged in. |
| `PATCH /v1/me/settings` | Partial edit, deep-merged. Publishes `privacy.changed` when `privacy.showFocusing` is sent. |
| `POST /v1/push-subscriptions` | Registers this browser; an existing endpoint transfers to the signed-in user. |
| `DELETE /v1/push-subscriptions` | Deletes this browser's subscription only if it belongs to the signed-in user. |
| `GET /v1/me/wallets` | Xu, XP, user level, XP of the next level and the Xu earned today (`getMyWallets`). |
| `GET /v1/me/focus-sessions` | The person's own focus sessions, newest first, signed cursor (`listMyFocusSessions`). |
| `GET /v1/me/focus-stats` | The person's own focus minutes today, this week and per day, `days` 1 to 365, default 7 (`getMyFocusStats`). |
| `GET /v1/me/items` | The wearables the person owns, newest first, retired styles included (`listMyItems`). |
| `GET /v1/me/friends/online` | Friends who are online and let the caller see it, with the xóm name only (`listOnlineFriends`). |
| `GET /v1/me/ledger` | The person's own ledger, newest first, optional `currency`, signed cursor (`listMyLedger`). |
| `GET /v1/me/spaces` | The spaces where the person is a member. |
| `POST /v1/connection-tokens` | Body `{ spaceId }`. Issues a short-lived, single-use connection token for that space; the client uses it to open the WebSocket on `apps/world`. |

## Notes

- Controllers only call use cases in `@xom/services` (through injected tokens). Field rules are in the contract, not here.
- The connection token is verified and consumed by `apps/world` before the upgrade, so it cannot be reused.

## Testing

Covered by `test/api.test.ts` (the login, me and connection-token flow, and the settings optimistic-lock conflict).
