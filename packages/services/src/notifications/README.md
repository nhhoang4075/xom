# Notification use cases

Purpose: manage browser push subscriptions, create notifications in the worker and read, count, and mark a user’s own notifications. The World realtime delivery reuses the unread count.

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `chat-mentions.ts` | `notifyChatMentions` | Resolves validated mentions and mentionAll audiences, checks account and member settings, inserts with `dedupe_key`, and publishes `notification.created` only for a new row. |
| `focus-check.ts` | `notifyFocusCheck` | Turns `focus.check_requested` into the `focus_check` notification, or `notification.push_requested` with in-app off. Skips a passed deadline and a muted xóm (spec/02 §6.2). |
| `join-request-notifications.ts` | `notifyJoinRequested`, `notifyJoinResolved` | Notifies the Owner/Admins of a new join request and the requester of the decision; nothing for a cancelled one. Deduplicated by request, state and recipient. |
| `space-event-notifications.ts` | `notifySpaceEventNotification` | Resolves recipients for member joins, rewards, completed quests, unlocked areas and opened votes, checks current membership and settings, and writes through the notification writer. |
| `recap-ready.ts` | `notifyRecapReady` | Tells everyone who was present that a recap draft is ready (`recap_ready`), once per person and session. Skips guests, former members, a muted xóm, a posted recap and a session older than 7 days. |
| `write-notification.ts` | `writeNotification` | The single notification insert and `notification.created` publisher used by notification services. |
| `chat-mentions.ts` | `notifyChatMentions` | Resolves validated mentions and mentionAll audiences, checks account and member settings, inserts with `dedupe_key` when in-app is enabled, and publishes `notification.push_requested` when only push is enabled. |
| `push-subscriptions.ts` | `registerPushSubscription`, `deletePushSubscription`, `deleteExpiredPushSubscription`, `listPushSubscriptions` | Registers the current browser endpoint, transfers an existing endpoint to its new user, deletes only the signed-in user's row, deletes expired endpoints for worker cleanup, and lists a user's endpoints for worker delivery. |
| `notifications.ts` | `listNotifications`, `markNotificationsRead` | Lists the signed-in user’s notifications with a signed cursor and marks them read. |
| `notification-kind.ts` | `knownNotificationKind` | Shares the supported-kind predicate used by the list and unread query. |
| `unread-count.ts` | `countUnreadNotifications` | Counts one user’s supported unread rows for REST and realtime delivery. |

## Rules

- The service is called by the worker consumer for `chat.sent`; it writes `notifications` through `packages/services`.
- Space and progress event notifications are created only for current recipients who have in-app notifications enabled and have not muted notifications for that xóm.
- The service is called by the worker consumer for `chat.sent`; it writes `notifications` through `packages/services` only when in-app notifications are enabled.
- Mention notification payloads contain linking IDs and flags only. Message text is not loaded or copied.
- `mention:{chatMessageId}:{userId}` makes a redelivered `chat.sent` idempotent.
- `mention:{chatMessageId}:{userId}` is also the stable `pushDeliveryId` when push is enabled and in-app notifications are disabled.
- `muteSpace` and `muteSpaceChat` suppress space notifications; the account's mention setting decides whether in-app, push, or both channels are enabled.
- Worker may only call `deleteExpiredPushSubscription` after Web Push returns 404 or 410; it cannot insert or update `push_subscriptions`.

`chat.sent` in a DM writes `chat_dm` for the recipient, or asks for Web Push only when in-app is off.
