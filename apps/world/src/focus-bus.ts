import type { EventBus } from "@xom/core/ports/event-bus";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import type { QueuedFact } from "@xom/services";
import { type BusRetryOptions, publishWithRetry } from "./bus-publish.ts";
import type { Logger } from "./logger.ts";

export type FocusBusRetryOptions = BusRetryOptions;

export async function emitFocusBusEvents(
  bus: EventBus | undefined,
  newId: () => string,
  log: Logger,
  written: readonly QueuedFact[],
  retryOptions: FocusBusRetryOptions,
  markPublished: (focusSessionId: string) => Promise<void>,
): Promise<void> {
  if (!bus) return;
  for (const { spaceId, fact } of written) {
    if (fact.kind === "focus_started") {
      await publishWithRetry(
        bus,
        {
          busEventId: newId(),
          type: "focus.started",
          v: BUS_EVENT_VERSION,
          t: fact.startedAt,
          spaceId,
          data: {
            focusSessionId: fact.focusSessionId,
            userId: fact.userId,
            rhythm: fact.rhythm,
            zoneId: fact.zoneId,
          },
        },
        log,
        retryOptions,
      );
    } else if (fact.kind === "focus_check_requested") {
      await publishWithRetry(
        bus,
        {
          busEventId: newId(),
          type: "focus.check_requested",
          v: BUS_EVENT_VERSION,
          t: fact.at,
          spaceId,
          data: {
            focusSessionId: fact.focusSessionId,
            userId: fact.userId,
            checkId: fact.checkId,
            deadline: fact.deadline,
          },
        },
        log,
        retryOptions,
      );
    } else if (fact.kind === "focus_ended") {
      const published = await publishWithRetry(
        bus,
        {
          busEventId: fact.focusSessionId,
          type: "focus.ended",
          v: BUS_EVENT_VERSION,
          t: fact.endedAt,
          spaceId,
          data: {
            focusSessionId: fact.focusSessionId,
            userId: fact.userId,
            rhythm: fact.rhythm,
            startedAt: fact.startedAt,
            endedAt: fact.endedAt,
            focusedMinutes: fact.focusedMinutes,
            reason: fact.reason,
          },
        },
        log,
        retryOptions,
      );
      if (published) await markPublished(fact.focusSessionId);
    }
  }
}
