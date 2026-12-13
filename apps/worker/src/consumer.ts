import type { Clock } from "@xom/core/ports/clock";
import type { EventBus, EventBusHandle } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";

import type { JobQueue } from "@xom/core/ports/job-queue";

import type { Logger } from "@xom/core/ports/logger";
import type { Notifier } from "@xom/core/ports/notifier";
import type { PresenceStore } from "@xom/core/ports/presence-store";
import type { RewardCapStore } from "@xom/core/ports/reward-cap-store";
import type { Db } from "@xom/db";
import type { BusEvent, BusEventType } from "@xom/protocol/bus";

export const WORKER_GROUP = "worker";

export type WorkerDeps = {
  db: Db;
  clock: Clock;
  ids: IdGenerator;
  eventBus: EventBus;
  capStore: RewardCapStore;
  jobQueue?: JobQueue;
  notifier: Notifier;
  presenceStore: PresenceStore;
  logger: Logger;
};

export type BusEventOf<T extends BusEventType> = Extract<BusEvent, { type: T }>;

export type Consumer<T extends BusEventType = BusEventType> = {
  name: string;
  types: readonly T[];
  handle(event: BusEventOf<T>, deps: WorkerDeps): Promise<void>;
};

export type AnyConsumer = {
  name: string;
  types: readonly BusEventType[];
  handle(event: never, deps: WorkerDeps): Promise<void>;
};

export function defineConsumer<const T extends BusEventType>(consumer: Consumer<T>): Consumer<T> {
  return consumer;
}

export type ConsumerRegistry = {
  consumers: readonly AnyConsumer[];
  types: readonly BusEventType[];
};

export function registerConsumers(list: readonly AnyConsumer[]): ConsumerRegistry {
  const names = new Set<string>();
  const types = new Set<BusEventType>();
  for (const c of list) {
    if (names.has(c.name)) throw new Error(`Duplicate consumer name "${c.name}"`);
    names.add(c.name);
    if (c.types.length === 0) throw new Error(`Consumer "${c.name}" has no event types`);
    for (const t of c.types) types.add(t);
  }
  return { consumers: list, types: [...types] };
}

export async function startConsumers(
  bus: EventBus,
  registry: ConsumerRegistry,
  deps: WorkerDeps,
  consumerName: string,
): Promise<EventBusHandle> {
  if (registry.consumers.length === 0) {
    deps.logger.warn("no consumers registered; not subscribing to the bus");
    return { stop: async () => {} };
  }
  return bus.subscribe(
    { group: WORKER_GROUP, consumer: consumerName, types: registry.types },
    async (event) => {
      const errors: unknown[] = [];
      for (const c of registry.consumers) {
        if (!c.types.includes(event.type)) continue;
        try {
          await c.handle(event as never, deps);
        } catch (err) {
          deps.logger.error(`consumer ${c.name} failed on ${event.type} ${event.busEventId}`, err);
          errors.push(err);
        }
      }
      if (errors.length > 0) throw errors[0];
    },
  );
}
