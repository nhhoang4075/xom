import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import { fullJitterDelay } from "@xom/core/rules";
import type { BusEvent } from "@xom/protocol/bus";
import type { Logger } from "./logger.ts";

const BUS_PUBLISH_ATTEMPTS = 3;
const BUS_RETRY_BASE_MS = 100;
const BUS_RETRY_CAP_MS = 500;

export interface BusRetryOptions {
  clock: Clock;
  retrySleep: (ms: number) => Promise<unknown>;
  random: () => number;
}

export async function publishWithRetry(
  bus: EventBus,
  busEvent: BusEvent,
  log: Logger,
  { clock, retrySleep, random }: BusRetryOptions,
): Promise<boolean> {
  const startedAt = clock.now().getTime();
  let lastError: unknown;
  for (let attempt = 0; attempt < BUS_PUBLISH_ATTEMPTS; attempt++) {
    try {
      await bus.publish(busEvent, { deduplicate: true });
      return true;
    } catch (error) {
      lastError = error;
      if (attempt + 1 < BUS_PUBLISH_ATTEMPTS) {
        await retrySleep(
          fullJitterDelay(attempt, {
            baseMs: BUS_RETRY_BASE_MS,
            capMs: BUS_RETRY_CAP_MS,
            random,
          }),
        );
      }
    }
  }
  const elapsedMs = clock.now().getTime() - startedAt;
  log.error(
    `failed to emit ${busEvent.type} after ${BUS_PUBLISH_ATTEMPTS} attempts (${elapsedMs}ms)`,
    lastError,
  );
  return false;
}
