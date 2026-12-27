# notifications

The signed-in notifications page (S17, F-NTF-01) filters loaded REST pages and incoming realtime notifications before grouping them by the user's local date. The default view includes every kind. Mentions include direct mentions, @all and replies to comments. Events and space activity have their own views.

The optional unread-only checkbox works with all four categories. The API filters by read status before pagination. The full and unread lists keep separate pages and cursors. Both receive realtime notifications and optimistic read updates. The unread view hides newly read rows immediately and restores them if saving fails.

Changing categories preserves the loaded pages. Users can load older notifications even if the current filter has no matches yet. Marking all notifications as read applies to the whole account.

## Files

| File | Responsibility |
| --- | --- |
| `page.tsx` | Loads pages of 20, applies the selected filter, and handles read actions and retries. |
| `page.module.css` | Its styles. |

## Testing

Run `bun test apps/web/test/notifications` from the repository root.
