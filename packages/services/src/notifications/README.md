# Notification use cases

Purpose: create notifications in the worker and answer the unread count query used by world realtime delivery.

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `chat-mentions.ts` | `notifyChatMentions` | Resolves validated mentions and mentionAll audiences, checks account and member settings, inserts with `dedupe_key`, and publishes `notification.created` only for a new row. |
| `unread-count.ts` | `countUnreadNotifications` | Counts unread rows for one user for the realtime message. |

## Rules

- The service is called by the worker consumer for `chat.sent`; it writes `notifications` through `packages/services`.
- Mention notification payloads contain linking IDs and flags only. Message text is not loaded or copied.
- `mention:{chatMessageId}:{userId}` makes a redelivered `chat.sent` idempotent.
- `muteSpace` and `muteSpaceChat` suppress space notifications; the account's `notifications.mention.in_app` setting must also be enabled.
