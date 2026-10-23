import type {
  EventBus,
  EventBusHandle,
  EventBusHandler,
  EventBusSubscription,
} from "@xom/core/ports/event-bus";
import {
  BUS_STREAM,
  type BusEvent,
  type BusEventType,
  parseStreamFields,
  toStreamFields,
} from "@xom/protocol/bus";
import type { RedisClient, SharedRedis } from "#src/redis/client.ts";

/** Tuỳ chọn của {@link RedisEventBus}. */
export type RedisEventBusOptions = {
  /** Tên stream. Mặc định `bus:activity` (spec/04 §13); chỉ đổi trong test để mỗi test có stream riêng. */
  stream?: string;
  /**
   * Event handler đã ném lỗi (hoặc consumer đã chết giữa chừng) chỉ được giao lại sau ít nhất bấy nhiêu mili-giây kể từ lúc lỗi
   * (mặc định 30 000). Đây là `min-idle-time` của XAUTOCLAIM. Handler chạy lâu hơn khoảng này thì consumer khác trong group có thể
   * nhận lại chính event đó khi nó còn đang chạy, nên đặt lớn hơn thời gian xử lý dài nhất của handler.
   */
  retryDelayMs?: number;
  /** Mỗi lần XREADGROUP chờ tối đa bấy nhiêu mili-giây (mặc định 2000). Cũng là độ trễ tối đa để thấy event pending đã đến hạn giao lại. */
  blockMs?: number;
  /** Độ dài stream tối đa xấp xỉ (XADD MAXLEN ~), mặc định 10 000, giống {@link MemoryEventBus}. Entry cũ hơn bị bỏ. */
  maxLen?: number;
  /** Đóng luôn client dùng chung khi `close()` (khi bus tự dựng client riêng, không chia sẻ với adapter khác). Mặc định false. */
  ownsRedis?: boolean;
};

type Fields = { type: string; payload: string };

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Mảng phẳng `[field, value, ...]` của một entry stream thành object. */
function toFields(flat: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i + 1 < flat.length; i += 2) out[flat[i] as string] = flat[i + 1] as string;
  return out;
}

type RawEntry = [id: string, flat: string[] | null];

/**
 * EventBus bằng Redis Streams (spec/03 §4: `EventBus` | Redis Streams; spec/04 §13), cùng hành vi với {@link MemoryEventBus} và
 * chạy chung bộ contract test.
 *
 * - `publish`: `XADD bus:activity * type <type> payload <json>`; `payload` là toàn bộ BusEvent, mã hoá bằng `toStreamFields` (validate
 *   schema, event sai thì ném và không ghi gì).
 * - `subscribe`: tạo consumer group nếu chưa có (`XGROUP CREATE ... 0 MKSTREAM`, nên group mới thấy cả event đã có trong stream),
 *   mỗi consumer một vòng đọc tuần tự từng event một trên kết nối chặn riêng (`duplicate()` của client dùng chung), mỗi vòng:
 *   `XAUTOCLAIM` event pending đã quá `retryDelayMs`, nếu không có thì `XREADGROUP ... BLOCK ... >`.
 * - Ack (`XACK`) sau khi handler resolve. Handler ném lỗi (hoặc payload hỏng) thì event ở lại pending, đồng hồ chờ được đặt lại, và
 *   `XAUTOCLAIM` giao lại cho một consumer của group sau `retryDelayMs`. Giao ít nhất một lần: bên nhận khử trùng bằng `busEventId`.
 * - `types` lọc theo consumer; event bị lọc vẫn được ack không gọi handler.
 * - `stop()` ngắt kết nối chặn, chờ event đang xử lý xong rồi thôi. Entry đã đọc về mà chưa ack thì được giao lại như trên.
 */
export class RedisEventBus implements EventBus {
  private readonly stream: string;
  private readonly retryDelayMs: number;
  private readonly blockMs: number;
  private readonly maxLen: number;
  private readonly ownsRedis: boolean;
  private readonly active = new Map<string, EventBusHandle>();

  constructor(
    private readonly redis: SharedRedis,
    options: RedisEventBusOptions = {},
  ) {
    this.stream = options.stream ?? BUS_STREAM;
    this.retryDelayMs = options.retryDelayMs ?? 30_000;
    this.blockMs = options.blockMs ?? 2000;
    this.maxLen = options.maxLen ?? 10_000;
    this.ownsRedis = options.ownsRedis ?? false;
  }

  async publish(event: BusEvent): Promise<void> {
    const fields = toStreamFields(event); // throws on an invalid event, nothing is published
    await this.redis.client.xadd(
      this.stream,
      "MAXLEN",
      "~",
      this.maxLen,
      "*",
      "type",
      fields.type,
      "payload",
      fields.payload,
    );
  }

  async subscribe(sub: EventBusSubscription, handler: EventBusHandler): Promise<EventBusHandle> {
    const id = `${sub.group}\u0000${sub.consumer}`;
    if (this.active.has(id))
      throw new Error(`Consumer "${sub.consumer}" already exists in group "${sub.group}"`);
    try {
      await this.redis.client.xgroup("CREATE", this.stream, sub.group, "0", "MKSTREAM");
    } catch (error) {
      if (!(error instanceof Error) || !error.message.startsWith("BUSYGROUP")) throw error;
    }
    if (this.active.has(id))
      throw new Error(`Consumer "${sub.consumer}" already exists in group "${sub.group}"`);

    const reader = this.redis.client.duplicate();
    let stopped = false;
    const loop = this.run(sub, handler, reader, () => stopped);
    let stopping: Promise<void> | null = null;
    const handle: EventBusHandle = {
      stop: () => {
        stopping ??= (async () => {
          stopped = true;
          reader.disconnect(); // aborts a blocked XREADGROUP
          await loop; // waits for the event being handled
          this.active.delete(id);
        })();
        return stopping;
      },
    };
    this.active.set(id, handle);
    return handle;
  }

  /** Dừng mọi đăng ký còn mở của bus này. Client dùng chung chỉ bị đóng khi bus sở hữu nó (`ownsRedis`); không thì đó là việc của {@link SharedRedis.close}. */
  async close(): Promise<void> {
    await Promise.all([...this.active.values()].map((h) => h.stop()));
    if (this.ownsRedis) await this.redis.close();
  }

  private async run(
    sub: EventBusSubscription,
    handler: EventBusHandler,
    reader: RedisClient,
    isStopped: () => boolean,
  ): Promise<void> {
    try {
      while (!isStopped()) {
        try {
          const entry = (await this.autoclaim(sub)) ?? (await this.read(sub, reader));
          if (entry) await this.handleEntry(sub, handler, entry);
        } catch {
          if (isStopped()) break; // the blocked read was cut by stop()
          await pause(Math.min(this.blockMs, 200)); // Redis hiccup: back off, then try again
        }
      }
    } finally {
      reader.disconnect();
    }
  }

  /** Lấy một event pending đã quá `retryDelayMs` (của consumer này hay của consumer khác đã chết), hoặc null. */
  private async autoclaim(sub: EventBusSubscription): Promise<RawEntry | null> {
    let cursor = "0-0";
    do {
      const reply = (await this.redis.client.xautoclaim(
        this.stream,
        sub.group,
        sub.consumer,
        this.retryDelayMs,
        cursor,
        "COUNT",
        1,
      )) as [string, RawEntry[], string[]?];
      cursor = reply[0];
      const entry = reply[1][0];
      if (entry) return entry;
    } while (cursor !== "0-0");
    return null;
  }

  /** Đọc một event mới của group cho consumer này, chờ tối đa `blockMs`. */
  private async read(sub: EventBusSubscription, reader: RedisClient): Promise<RawEntry | null> {
    const reply = (await reader.xreadgroup(
      "GROUP",
      sub.group,
      sub.consumer,
      "COUNT",
      1,
      "BLOCK",
      this.blockMs,
      "STREAMS",
      this.stream,
      ">",
    )) as [string, RawEntry[]][] | null;
    return reply?.[0]?.[1]?.[0] ?? null;
  }

  private async handleEntry(
    sub: EventBusSubscription,
    handler: EventBusHandler,
    [entryId, flat]: RawEntry,
  ): Promise<void> {
    const { client } = this.redis;
    if (!flat) {
      await client.xack(this.stream, sub.group, entryId); // trimmed away: nothing left to deliver
      return;
    }
    const fields = toFields(flat) as Partial<Fields>;
    try {
      // Filtered-out events are acked without calling the handler.
      if (!sub.types || sub.types.includes(fields.type as BusEventType)) {
        await handler(parseStreamFields({ payload: fields.payload ?? "" }));
      }
    } catch {
      // Not acked: it stays pending. Restart its idle clock so it is redelivered `retryDelayMs` after this failure.
      await client.xclaim(this.stream, sub.group, sub.consumer, 0, entryId, "JUSTID").catch(() => undefined);
      return;
    }
    await client.xack(this.stream, sub.group, entryId);
  }
}
