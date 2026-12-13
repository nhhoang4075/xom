# lib/push

Web Push helpers: pure capability checks, status mapping and VAPID key conversion, plus the logout cleanup that removes this browser's subscription.

## Files

| File | Responsibility |
| --- | --- |
| `web-push.ts` | `webPushSupport`, `webPushStatus`, `webPushStatusMessage` and `vapidPublicKeyBytes`. |
| `release-push-subscription.ts` | `releasePushSubscription`: deletes this browser's subscription on the server and unsubscribes it; called before logout while the session is still valid. |

## Testing

`apps/web/test/push/web-push.test.ts` covers support, status and key conversion; `release-push-subscription.test.ts` covers the logout cleanup.
