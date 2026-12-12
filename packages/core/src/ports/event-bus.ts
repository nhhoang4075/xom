import type { BusEvent, BusEventType } from "@xom/protocol/bus";

export const BUS_RETENTION_MS = 7 * 24 * 3_600_000;

export type EventBusSubscription = {
  group: string;
  consumer: string;
  types?: readonly BusEventType[];
};

export type EventBusHandler = (event: BusEvent) => Promise<void>;

export type EventBusHandle = {
  stop(): Promise<void>;
};

export type EventBusPublishOptions = {
  deduplicate?: boolean;
  deduplicationKey?: string;
};

export interface EventBus {
  publish(event: BusEvent, options?: EventBusPublishOptions): Promise<void>;

  subscribe(sub: EventBusSubscription, handler: EventBusHandler): Promise<EventBusHandle>;
}
