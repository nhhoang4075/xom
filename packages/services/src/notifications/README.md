# Notification use cases

Purpose: create notifications in the worker and answer the unread count query used by world realtime delivery.

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `chat-mentions.ts` | `notifyChatMentions` | Resolves validated mentions and mentionAll audiences, checks account and member settings, inserts with `dedupe_key`, and publishes `notification.created` only for a new row. |
| `space-event-notifications.ts` | `notifySpaceEventNotification` | Resolves recipients for member joins, rewards, completed quests, unlocked areas and opened votes, checks current membership and settings, and writes through the notification writer. |
| `write-notification.ts` | `writeNotification` | The single notification insert and `notification.created` publisher used by notification services. |
| `unread-count.ts` | `countUnreadNotifications` | Counts unread rows for one user for the realtime message. |

## Rules

- The service is called by the worker consumer for `chat.sent`; it writes `notifications` through `packages/services`.
- Space and progress event notifications are created only for current recipients who have in-app notifications enabled and have not muted notifications for that xóm.
- Mention notification payloads contain linking IDs and flags only. Message text is not loaded or copied.
- `mention:{chatMessageId}:{userId}` makes a redelivered `chat.sent` idempotent.
- `muteSpace` and `muteSpaceChat` suppress space notifications; the account's `notifications.mention.in_app` setting must also be enabled.
