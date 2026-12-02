import type { BusEvent, BusEventType } from "@xom/protocol/bus";

export type EventBusSubscription = {
  group: string;
  consumer: string;
  types?: readonly BusEventType[];
};

export type EventBusHandler = (event: BusEvent) => Promise<void>;

export type EventBusHandle = {
  stop(): Promise<void>;
};

export interface EventBus {
  publish(event: BusEvent): Promise<void>;

  subscribe(sub: EventBusSubscription, handler: EventBusHandler): Promise<EventBusHandle>;
}
