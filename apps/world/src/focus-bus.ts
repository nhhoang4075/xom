import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import { fullJitterDelay } from "@xom/core/rules";
import type { BusEvent } from "@xom/protocol/bus";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import type { QueuedFact } from "@xom/services";
import type { Logger } from "./logger.ts";

const FOCUS_END_PUBLISH_ATTEMPTS = 3;
const FOCUS_END_RETRY_BASE_MS = 100;
const FOCUS_END_RETRY_CAP_MS = 500;

export interface FocusBusRetryOptions {
  clock: Clock;
  retrySleep: (ms: number) => Promise<unknown>;
  random: () => number;
}

async function publishFocusEnded(
  bus: EventBus,
  busEvent: BusEvent,
  log: Logger,
  { clock, retrySleep, random }: FocusBusRetryOptions,
): Promise<boolean> {
  const startedAt = clock.now().getTime();
  let lastError: unknown;
  for (let attempt = 0; attempt < FOCUS_END_PUBLISH_ATTEMPTS; attempt++) {
    try {
      await bus.publish(busEvent, { deduplicate: true });
      return true;
    } catch (error) {
      lastError = error;
      if (attempt + 1 < FOCUS_END_PUBLISH_ATTEMPTS) {
        await retrySleep(
          fullJitterDelay(attempt, {
            baseMs: FOCUS_END_RETRY_BASE_MS,
            capMs: FOCUS_END_RETRY_CAP_MS,
            random,
          }),
        );
      }
    }
  }
  const elapsedMs = clock.now().getTime() - startedAt;
  log.error(
    `failed to emit focus.ended after ${FOCUS_END_PUBLISH_ATTEMPTS} attempts (${elapsedMs}ms)`,
    lastError,
  );
  return false;
}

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
      const published = await publishFocusEnded(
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
