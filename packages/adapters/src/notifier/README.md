# Notifier adapters

Purpose: deliver browser notifications through Web Push.

## Files

| File | Responsibility |
| --- | --- |
| `web-push.ts` | `WebPushNotifier`: sends the serialized notification payload through VAPID using `web-push`. |
| `fake.ts` | `FakeNotifier`: records payloads in memory and can return chosen status codes or fail chosen sends. |

`createNotifier` selects the fake in dev and test. Production requires `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`.
