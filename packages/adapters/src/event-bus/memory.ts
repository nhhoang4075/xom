import {
  BUS_RETENTION_MS,
  type EventBus,
  type EventBusHandle,
  type EventBusHandler,
  type EventBusPublishOptions,
  type EventBusSubscription,
} from "@xom/core/ports/event-bus";
import { type BusEvent, type BusEventType, parseStreamFields, toStreamFields } from "@xom/protocol/bus";

export type MemoryEventBusOptions = {
  retryDelayMs?: number;
  maxLen?: number;
  maxDeliveries?: number;
  onDeadLetter?: (dead: MemoryDeadLetter) => void;
};

export type MemoryDeadLetter = {
  type: string;
  payload: string;
  error: string;
  deliveries: number;
  failedAt: number;
  group: string;
};

type Entry = { fields: { type: string; payload: string }; notBefore: number; deliveries: number };
type ConsumerState = {
  name: string;
  types: readonly BusEventType[] | undefined;
  handler: EventBusHandler;
  busy: Promise<void> | null;
  stopped: boolean;
};
type GroupState = {
  backlog: Entry[];
  consumers: Map<string, ConsumerState>;
  timer: ReturnType<typeof setTimeout> | null;
};

export class MemoryEventBus implements EventBus {
  private readonly retryDelayMs: number;
  private readonly maxLen: number;
  private readonly maxDeliveries: number;
  private readonly onDeadLetter: (dead: MemoryDeadLetter) => void;
  private readonly dead: MemoryDeadLetter[] = [];
  private readonly log: Entry["fields"][] = [];
  private readonly publishedIds = new Map<string, number>();
  private readonly groups = new Map<string, GroupState>();

  constructor(options: MemoryEventBusOptions = {}) {
    this.retryDelayMs = options.retryDelayMs ?? 20;
    this.maxLen = options.maxLen ?? 10_000;
    this.maxDeliveries = options.maxDeliveries ?? 5;
    this.onDeadLetter = options.onDeadLetter ?? (() => {});
  }

  deadLetters(): MemoryDeadLetter[] {
    return [...this.dead];
  }

  async publish(event: BusEvent, options?: EventBusPublishOptions): Promise<void> {
    const fields = toStreamFields(event);
    const deduplicationKey = options?.deduplicate
      ? (options.deduplicationKey ?? event.busEventId)
      : undefined;
    if (deduplicationKey && this.wasPublished(deduplicationKey)) return;
    this.log.push(fields);
    if (this.log.length > this.maxLen) this.log.shift();
    for (const [name, group] of this.groups) {
      group.backlog.push({ fields, notBefore: 0, deliveries: 0 });
      this.kick(name);
    }
  }

  private wasPublished(busEventId: string): boolean {
    const now = Date.now();
    for (const [id, expiresAt] of this.publishedIds) {
      if (expiresAt > now) break;
      this.publishedIds.delete(id);
    }
    if (this.publishedIds.has(busEventId)) return true;
    this.publishedIds.set(busEventId, now + BUS_RETENTION_MS);
    return false;
  }

  async subscribe(sub: EventBusSubscription, handler: EventBusHandler): Promise<EventBusHandle> {
    let group = this.groups.get(sub.group);
    if (!group) {
      group = {
        backlog: this.log.map((fields) => ({ fields, notBefore: 0, deliveries: 0 })),
        consumers: new Map(),
        timer: null,
      };
      this.groups.set(sub.group, group);
    }
    if (group.consumers.has(sub.consumer))
      throw new Error(`Consumer "${sub.consumer}" already exists in group "${sub.group}"`);
    const consumer: ConsumerState = {
      name: sub.consumer,
      types: sub.types,
      handler,
      busy: null,
      stopped: false,
    };
    group.consumers.set(sub.consumer, consumer);
    this.kick(sub.group);

    return {
      stop: async () => {
        consumer.stopped = true;
        if (group.consumers.get(sub.consumer) === consumer) group.consumers.delete(sub.consumer);
        if (group.consumers.size === 0 && group.timer) {
          clearTimeout(group.timer);
          group.timer = null;
        }
        await consumer.busy;
      },
    };
  }

  private kick(groupName: string): void {
    const group = this.groups.get(groupName);
    if (!group) return;
    const now = Date.now();
    for (const consumer of group.consumers.values()) {
      if (consumer.busy || consumer.stopped) continue;
      const i = group.backlog.findIndex((e) => e.notBefore <= now);
      if (i < 0) break;
      const [entry] = group.backlog.splice(i, 1);
      if (entry) consumer.busy = this.deliver(groupName, group, consumer, entry);
    }
    if (group.timer) {
      clearTimeout(group.timer);
      group.timer = null;
    }
    const idle = [...group.consumers.values()].some((c) => !c.busy && !c.stopped);
    const next = group.backlog.reduce<number | null>(
      (min, e) => (e.notBefore > now && (min === null || e.notBefore < min) ? e.notBefore : min),
      null,
    );
    if (idle && next !== null) {
      group.timer = setTimeout(() => {
        group.timer = null;
        this.kick(groupName);
      }, next - now);
    }
  }

  private async deliver(
    groupName: string,
    group: GroupState,
    consumer: ConsumerState,
    entry: Entry,
  ): Promise<void> {
    await Promise.resolve();
    entry.deliveries++;
    try {
      if (!consumer.types || consumer.types.includes(entry.fields.type as BusEventType)) {
        await consumer.handler(parseStreamFields(entry.fields));
      }
    } catch (error) {
      if (entry.deliveries >= this.maxDeliveries) {
        const dead: MemoryDeadLetter = {
          ...entry.fields,
          error: (error instanceof Error ? `${error.name}: ${error.message}` : String(error)).slice(0, 500),
          deliveries: entry.deliveries,
          failedAt: Date.now(),
          group: groupName,
        };
        this.dead.push(dead);
        this.onDeadLetter(dead);
      } else {
        group.backlog.push({ ...entry, notBefore: Date.now() + this.retryDelayMs });
      }
    } finally {
      consumer.busy = null;
      this.kick(groupName);
    }
  }
}
