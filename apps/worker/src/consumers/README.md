# Consumers

Purpose: one file per consumer that the worker runs. `index.ts` exports the list `consumers` that `main.ts` registers.

## Files

| File | Responsibility |
| --- | --- |
| `index.ts` | Exports the `consumers` array registered by `main.ts`. |
| `focus-rewards.ts` | Consumes `focus.ended` and credits counted work under the user's effective local day and shared daily cap. |
| `gathering-rewards.ts` | Records a close check in PostgreSQL before acknowledging the exit. Uses the persisted exit timestamp to schedule or run it after the two-minute dip tolerance. |
| `collab-rewards.ts` | Checks committed whiteboard update evidence when a batch arrives after its gathering has closed. Gathering closure checks evidence committed earlier. |
| `meetup-rewards.ts` | Consumes `meetup.ended` and rewards on-time attendees and the host through `rewardMeetup`. Attendance is saved before the event is published. |
| `chat-mention-notifier.ts` | Consumes `chat.sent` and creates a mention notification for each eligible recipient. |
| `space-event-notifier.ts` | Consumes member, reward, quest, area and vote-opened events and creates notifications for eligible recipients. |
| `join-request-notifier.ts` | Consumes `join.requested` and `join.resolved` and notifies the Owner/Admins or the requester. |
| `meetup-reminder-scheduler.ts` | Consumes `meetup.created`, `meetup.updated` and `meetup.cancelled`, reads the current event and adds or removes one reminder job per occurrence. An event created or moved to less than 10 minutes ahead (30 s tolerance) gets no reminder. The recovery scan in `jobs/meetup-reminder.ts` follows the same rule by reading when the event was last saved. |
| `notification-push-notifier.ts` | Consumes `notification.created` and `notification.push_requested`, checks account, member, and available per-space presence settings, and sends each eligible push through `Notifier`. |
| `recap-notifier.ts` | Consumes `gathering.ended`, `focus.ended` and `meetup.ended` and sends `recap_ready` to the people who were present. For an event it repeats what `jobs/meetup-recaps.ts` sent sooner, which the dedupe key drops. |
| `focus-check-notifier.ts` | Consumes `focus.check_requested` and notifies the person of the focus check-in. |

## Adding a consumer

1. Create one file here, built with `defineConsumer` from `#src/consumer.ts`. Give it a unique `name` and a non-empty `types` list of BusEvent types from `@xom/protocol/bus`.
2. Make `handle` idempotent: key its writes on `event.busEventId` or a key derived from it. Redelivery is normal (see `../README.md`).
3. Let `handle` throw on failure, so the event is redelivered. Do not swallow the error.
4. Add the consumer to the `consumers` array in `index.ts`.
5. Do all DB writes through `packages/services`; the worker does not import `drizzle-orm`.

## Testing

The registry and dispatch are covered by `test/consumer.test.ts`. The worker reward flow is covered by `test/consumers/rewards.test.ts`; mention notification creation and replay by `test/chat-mention-notifier.test.ts`.
