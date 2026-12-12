import type { EventBus } from "@xom/core/ports/event-bus";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import type { QueuedFact } from "@xom/services";
import type { Logger } from "./logger.ts";

export async function emitFocusBusEvents(
  bus: EventBus | undefined,
  newId: () => string,
  log: Logger,
  written: readonly QueuedFact[],
): Promise<void> {
  if (!bus) return;
  for (const { spaceId, fact } of written) {
    if (fact.kind === "focus_started") {
      await bus
        .publish({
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
        })
        .catch((err) => log.error("failed to emit focus.started", err));
    } else if (fact.kind === "focus_ended") {
      await bus
        .publish({
          busEventId: newId(),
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
        })
        .catch((err) => log.error("failed to emit focus.ended", err));
    }
  }
}
