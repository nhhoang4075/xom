import type {
  EventBus,
  EventBusHandle,
  EventBusHandler,
  EventBusSubscription,
} from "@xom/core/ports/event-bus";
import { type BusEvent, type BusEventType, parseStreamFields, toStreamFields } from "@xom/protocol/bus";

/** Tuỳ chọn của {@link MemoryEventBus}. */
export type MemoryEventBusOptions = {
  /**
   * Sau khi handler ném lỗi, event chỉ được giao lại sau ít nhất bấy nhiêu mili-giây (mặc định 20). Bản bộ nhớ đặt nhỏ để test
   * chạy nhanh; adapter Redis dùng khoảng chờ `XAUTOCLAIM` riêng (cấu hình ở adapter đó).
   */
  retryDelayMs?: number;
  /** Số entry tối đa giữ lại cho group sinh sau (mặc định 10 000); entry cũ hơn bị bỏ. Bản bộ nhớ chỉ cho dev/test nên vẫn cắt theo số lượng, không theo tuổi như adapter Redis. */
  maxLen?: number;
  /** Số LẦN GIAO tối đa (lần đầu + giao lại) cho mỗi event của mỗi group, mặc định 5, giống adapter Redis. Lần cuối vẫn lỗi thì event vào {@link MemoryEventBus.deadLetters}. */
  maxDeliveries?: number;
  /** Gọi mỗi khi một event bị đưa vào danh sách lỗi. Mặc định không làm gì (đọc bằng `deadLetters()`). */
  onDeadLetter?: (dead: MemoryDeadLetter) => void;
};

/** Một event đã giao hết số lần cho phép mà vẫn lỗi (tương ứng entry của stream `<stream>:dead` ở adapter Redis). */
export type MemoryDeadLetter = {
  /** Field gốc của entry (`type`, `payload`). */
  type: string;
  payload: string;
  /** Lỗi rút gọn (tối đa 500 ký tự). */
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
  /** Promise của event đang xử lý (null = rảnh). `stop()` chờ nó. */
  busy: Promise<void> | null;
  stopped: boolean;
};
type GroupState = {
  backlog: Entry[];
  consumers: Map<string, ConsumerState>;
  timer: ReturnType<typeof setTimeout> | null;
};

/**
 * EventBus trong bộ nhớ cho dev/test (spec/03 §4: `EventBus` | Redis Streams | bộ nhớ). Bắt chước ngữ nghĩa Redis Streams
 * consumer group của spec/04 §13 để mọi bộ contract test chạy được trên cả hai adapter:
 *
 * - Cùng khuôn entry với stream `bus:activity`: `publish` mã hoá bằng `toStreamFields` (field `type` + `payload` JSON, validate
 *   schema BusEvent, event sai thì ném và không được phát), người nhận đọc lại bằng `parseStreamFields`, nên handler luôn nhận
 *   một bản sao đã qua schema chứ không phải chính object của bên phát.
 * - Mỗi group nhận mọi event; các consumer trong cùng group chia nhau (mỗi event đúng một consumer tại một thời điểm, mỗi
 *   consumer xử lý tuần tự từng event một). Group mới thấy cả các event còn giữ trong stream từ trước (như `XGROUP CREATE ... 0`),
 *   nên event phát trước khi worker khởi động không bị mất.
 * - Ack sau khi handler resolve. Handler ném lỗi (hoặc payload hỏng) thì event quay lại hàng chờ của group và được giao lại (cho
 *   consumer nào rảnh, có thể là chính nó) sau ít nhất `retryDelayMs` cố định (bản bộ nhớ chỉ cho dev/test nên không backoff).
 *   Giao ít nhất một lần, nên bên nhận phải khử trùng bằng `busEventId`.
 * - Dead-letter như adapter Redis: tối đa `maxDeliveries` (5) lần giao tổng cộng cho mỗi event/group; lần cuối vẫn lỗi thì event
 *   vào danh sách {@link deadLetters} (field gốc + lỗi + số lần giao + thời điểm + group) và coi như đã ack.
 * - `types` lọc theo consumer; event bị lọc vẫn được ack để group không kẹt. Các consumer cùng group nên dùng cùng `types`
 *   (event nào bị consumer lọc đi là đã ack cho cả group).
 * - `stop()` ngừng nhận event mới và chờ event đang xử lý của consumer đó xong.
 */
export class MemoryEventBus implements EventBus {
  private readonly retryDelayMs: number;
  private readonly maxLen: number;
  private readonly maxDeliveries: number;
  private readonly onDeadLetter: (dead: MemoryDeadLetter) => void;
  private readonly dead: MemoryDeadLetter[] = [];
  private readonly log: Entry["fields"][] = [];
  private readonly groups = new Map<string, GroupState>();

  constructor(options: MemoryEventBusOptions = {}) {
    this.retryDelayMs = options.retryDelayMs ?? 20;
    this.maxLen = options.maxLen ?? 10_000;
    this.maxDeliveries = options.maxDeliveries ?? 5;
    this.onDeadLetter = options.onDeadLetter ?? (() => {});
  }

  /** Các event đã vào danh sách lỗi (bản sao), theo thứ tự thời gian. */
  deadLetters(): MemoryDeadLetter[] {
    return [...this.dead];
  }

  async publish(event: BusEvent): Promise<void> {
    const fields = toStreamFields(event); // throws on an invalid event, nothing is published
    this.log.push(fields);
    if (this.log.length > this.maxLen) this.log.shift();
    for (const [name, group] of this.groups) {
      group.backlog.push({ fields, notBefore: 0, deliveries: 0 });
      this.kick(name);
    }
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

  /** Giao các entry đã đến hạn cho consumer rảnh của group, rồi hẹn giờ cho entry còn phải chờ giao lại. */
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
    // Yield first so `consumer.busy` is assigned before this body can finish (a filtered or sync-throwing event).
    await Promise.resolve();
    entry.deliveries++;
    try {
      // Filtered-out events are acked without calling the handler.
      if (!consumer.types || consumer.types.includes(entry.fields.type as BusEventType)) {
        await consumer.handler(parseStreamFields(entry.fields));
      }
    } catch (error) {
      if (entry.deliveries >= this.maxDeliveries) {
        // Out of deliveries: dead-letter it and treat it as acked.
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
        // Not acked: back to the group's backlog, redelivered after retryDelayMs.
        group.backlog.push({ ...entry, notBefore: Date.now() + this.retryDelayMs });
      }
    } finally {
      consumer.busy = null;
      this.kick(groupName);
    }
  }
}
