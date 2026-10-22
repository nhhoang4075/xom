/**
 * Khung consumer của worker (spec/03 §2 apps/worker, §6 luồng thưởng; spec/04 §13).
 * Một `Consumer` xử lý một hay vài `type` BusEvent. Worker đăng ký MỘT subscription cho cả consumer group `worker`
 * (types = hợp các `types` của mọi consumer) rồi chia event cho từng consumer theo `type`; không đăng ký mỗi consumer một
 * subscription vì event bị lọc ở một consumer là đã ack cho cả group.
 */
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus, EventBusHandle } from "@xom/core/ports/event-bus";
import type { Db } from "@xom/db";
import type { BusEvent, BusEventType } from "@xom/protocol/bus";
import type { Logger } from "#src/logger.ts";

/** Tên consumer group của worker trên stream `bus:activity` (spec/04 §13). */
export const WORKER_GROUP = "worker";

/** Thứ consumer được dùng: DB (qua `packages/services`), đồng hồ, log. */
export type WorkerDeps = { db: Db; clock: Clock; logger: Logger };

/** Event của một `type` cụ thể, ví dụ `BusEventOf<"focus.ended">`. */
export type BusEventOf<T extends BusEventType> = Extract<BusEvent, { type: T }>;

/**
 * Một consumer: `name` (duy nhất), `types` nó nhận, và `handle`. Giao ít nhất một lần nên `handle` phải khử trùng bằng
 * `event.busEventId` (hoặc khoá suy ra từ nó) khi ghi sổ (spec/04 §13 "Khử trùng"). `handle` ném lỗi thì event được giao lại.
 */
export type Consumer<T extends BusEventType = BusEventType> = {
  name: string;
  types: readonly T[];
  handle(event: BusEventOf<T>, deps: WorkerDeps): Promise<void>;
};

/** Consumer đã xoá kiểu event cụ thể, để gom nhiều consumer khác `types` vào một danh sách. Mọi {@link Consumer} gán được vào đây. */
export type AnyConsumer = {
  name: string;
  types: readonly BusEventType[];
  handle(event: never, deps: WorkerDeps): Promise<void>;
};

/** Khai báo một consumer có kiểu event suy ra từ `types` (không cần ép kiểu ở nơi gọi). */
export function defineConsumer<const T extends BusEventType>(consumer: Consumer<T>): Consumer<T> {
  return consumer;
}

/** Bộ consumer đã đăng ký: tên duy nhất, và `types` gộp để subscribe. */
export type ConsumerRegistry = {
  consumers: readonly AnyConsumer[];
  /** Hợp các `type` của mọi consumer (không trùng). */
  types: readonly BusEventType[];
};

/** Gom các consumer thành một registry; trùng tên hoặc `types` rỗng thì ném lỗi (types rỗng sẽ bị bus hiểu là "nhận mọi type"). */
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

/**
 * Bắt đầu đọc EventBus cho registry: một subscription của group `worker`. Mỗi event đi tới mọi consumer có `type` đó, lần
 * lượt; một consumer lỗi không chặn các consumer khác, nhưng sau khi chạy hết thì ném lỗi đầu tiên để bus giao lại event
 * (các consumer đã xong sẽ được gọi lại, nên chúng phải idempotent). Registry rỗng thì không subscribe.
 */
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
