import type { EventBus } from "@xom/core/ports/event-bus";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import type { QueuedFact, StaleFocusSession } from "@xom/services";
import type { Logger } from "./logger.ts";

export function emitFocusBusEvents(
  bus: EventBus | undefined,
  newId: () => string,
  log: Logger,
  written: readonly QueuedFact[],
): void {
  if (!bus) return;
  for (const { spaceId, fact } of written) {
    if (fact.kind === "focus_started") {
      void bus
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
      void bus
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

export function emitStaleFocusBusEvents(
  bus: EventBus | undefined,
  newId: () => string,
  log: Logger,
  sessions: readonly StaleFocusSession[],
): void {
  if (!bus) return;
  for (const session of sessions) {
    void bus
      .publish({
        busEventId: newId(),
        type: "focus.ended",
        v: BUS_EVENT_VERSION,
        t: session.endedAt.getTime(),
        spaceId: session.spaceId,
        data: {
          focusSessionId: session.id,
          userId: session.userId,
          rhythm: session.rhythm,
          startedAt: session.startedAt.getTime(),
          endedAt: session.endedAt.getTime(),
          focusedMinutes: Math.floor(session.focusedSeconds / 60),
          reason: "disconnected",
        },
      })
      .catch((err) => log.error("failed to emit stale focus.ended", err));
  }
}
