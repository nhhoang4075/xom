# Notification use cases

Purpose: manage browser push subscriptions, create notifications in the worker and answer the unread count query used by world realtime delivery.

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `chat-mentions.ts` | `notifyChatMentions` | Resolves validated mentions and mentionAll audiences, checks account and member settings, inserts with `dedupe_key`, and publishes `notification.created` only for a new row. |
| `space-event-notifications.ts` | `notifySpaceEventNotification` | Resolves recipients for member joins, rewards, completed quests, unlocked areas and opened votes, checks current membership and settings, and writes through the notification writer. |
| `write-notification.ts` | `writeNotification` | The single notification insert and `notification.created` publisher used by notification services. |
| `chat-mentions.ts` | `notifyChatMentions` | Resolves validated mentions and mentionAll audiences, checks account and member settings, inserts with `dedupe_key` when in-app is enabled, and publishes `notification.push_requested` when only push is enabled. |
| `push-subscriptions.ts` | `registerPushSubscription`, `deletePushSubscription`, `deleteExpiredPushSubscription`, `listPushSubscriptions` | Registers the current browser endpoint, transfers an existing endpoint to its new user, deletes only the signed-in user's row, deletes expired endpoints for worker cleanup, and lists a user's endpoints for worker delivery. |
| `unread-count.ts` | `countUnreadNotifications` | Counts unread rows for one user for the realtime message. |

## Rules

- The service is called by the worker consumer for `chat.sent`; it writes `notifications` through `packages/services`.
- Space and progress event notifications are created only for current recipients who have in-app notifications enabled and have not muted notifications for that xóm.
- The service is called by the worker consumer for `chat.sent`; it writes `notifications` through `packages/services` only when in-app notifications are enabled.
- Mention notification payloads contain linking IDs and flags only. Message text is not loaded or copied.
- `mention:{chatMessageId}:{userId}` makes a redelivered `chat.sent` idempotent.
- `mention:{chatMessageId}:{userId}` is also the stable `pushDeliveryId` when push is enabled and in-app notifications are disabled.
- `muteSpace` and `muteSpaceChat` suppress space notifications; the account's mention setting decides whether in-app, push, or both channels are enabled.
- Worker may only call `deleteExpiredPushSubscription` after Web Push returns 404 or 410; it cannot insert or update `push_subscriptions`.
