import type {
  EventBus,
  EventBusHandle,
  EventBusHandler,
  EventBusSubscription,
} from "@xom/core/ports/event-bus";
import { fullJitterDelay } from "@xom/core/rules/backoff";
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
   * Nền (ms) của backoff giao lại: sau lần giao thứ `k` thất bại, event được giao lại sau một khoảng ngẫu nhiên (full jitter) trong
   * 0..min(`retryCapMs`, `retryBaseMs` × 2^(k-1)) (mặc định 30 000, tức lần giao lại đầu trong 0..30 giây). Xem {@link fullJitterDelay}.
   */
  retryBaseMs?: number;
  /**
   * Trần (ms) của backoff giao lại (mặc định 600 000 = 10 phút). Đây cũng là `min-idle-time` của XAUTOCLAIM, nên một event đang được
   * xử lý (hoặc consumer đã chết giữa chừng) chỉ bị consumer khác giành lại sau chừng này thời gian: đặt lớn hơn thời gian xử lý dài
   * nhất của handler.
   */
  retryCapMs?: number;
  /** Số LẦN GIAO tối đa (lần đầu + giao lại) cho mỗi event, mặc định 5. Lần giao cuối vẫn lỗi thì event vào `<stream>:dead`. */
  maxDeliveries?: number;
  /** Giả lập nguồn ngẫu nhiên của jitter, trả số trong [0, 1). Chỉ để test. */
  random?: () => number;
  /** Đồng hồ (epoch ms) dùng để tính ngưỡng tuổi và dấu thời điểm của dead-letter. Mặc định `Date.now`. Chỉ đổi trong test. */
  now?: () => number;
  /** Mỗi lần XREADGROUP chờ tối đa bấy nhiêu mili-giây (mặc định 2000). Cũng là độ trễ tối đa để thấy event pending đã đến hạn giao lại. */
  blockMs?: number;
  /** Giữ event trong stream theo TUỔI, mili-giây (mặc định 7 ngày). Mỗi `publish` cắt entry cũ hơn (XADD MINID). */
  retentionMs?: number;
  /**
   * Trần an toàn số entry của stream (mặc định 500 000, xấp xỉ). Redis không cho XADD đặt cả MINID lẫn MAXLEN, nên sau mỗi XADD
   * adapter đọc XLEN và chỉ khi vượt trần mới XTRIM MAXLEN; entry bị cắt vì trần (khi chưa đến tuổi) được báo qua `onOverflow`.
   */
  maxEntries?: number;
  /** Cắt chính xác (`=`) thay vì xấp xỉ (`~`). Mặc định false (xấp xỉ, rẻ hơn); test với số nhỏ cần true vì `~` chỉ bỏ cả nút (~100 entry). */
  exactTrim?: boolean;
  /** Gọi (tối đa mỗi `overflowWarnIntervalMs`) khi trần `maxEntries` làm mất entry chưa đến tuổi. Mặc định `console.warn`. */
  onOverflow?: (info: { stream: string; maxEntries: number; removed: number; length: number }) => void;
  /** Khoảng tối thiểu giữa hai lần gọi `onOverflow` (mặc định 60 000); số entry mất trong khoảng đó được cộng dồn vào `removed`. */
  overflowWarnIntervalMs?: number;
  /** Số entry tối đa (xấp xỉ) của stream lỗi `<stream>:dead` (XADD MAXLEN ~), mặc định 5000. */
  deadMaxLen?: number;
  /** Gọi mỗi khi một event bị đưa vào stream lỗi. Mặc định `console.warn`. */
  onDeadLetter?: (info: {
    stream: string;
    group: string;
    entryId: string;
    deliveries: number;
    error: string;
  }) => void;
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
 * - `publish`: `XADD bus:activity MINID [~] <now - retentionMs> * type <type> payload <json>`; `payload` là toàn bộ BusEvent, mã hoá
 *   bằng `toStreamFields` (validate schema, event sai thì ném và không ghi gì). Event giữ theo tuổi (mặc định 7 ngày), không theo số
 *   lượng, để worker chậm hay ngừng một thời gian không làm mất event thưởng. Trần an toàn `maxEntries` (500 000) là XTRIM riêng
 *   khi XLEN vượt, và báo qua `onOverflow`.
 * - `subscribe`: tạo consumer group nếu chưa có (`XGROUP CREATE ... 0 MKSTREAM`, nên group mới thấy cả event đã có trong stream),
 *   mỗi consumer một vòng đọc tuần tự từng event một trên kết nối chặn riêng (`duplicate()` của client dùng chung), mỗi vòng:
 *   `XAUTOCLAIM` event pending đã quá `retryCapMs` idle, nếu không có thì `XREADGROUP ... BLOCK ... >`.
 * - Ack (`XACK`) sau khi handler resolve. Handler ném lỗi (hoặc payload hỏng) thì event ở lại pending và được giao lại sau một khoảng
 *   exponential backoff + full jitter (0..min(`retryCapMs`, `retryBaseMs` × 2^n), n = số lần giao đã xảy ra - 1; hạn giao lại là
 *   đồng hồ idle của entry bị dời, xem `fail`). Tối đa `maxDeliveries` (5) lần giao; lần cuối vẫn lỗi thì entry được chép sang
 *   `<stream>:dead` rồi ack. Giao ít nhất một lần: bên nhận khử trùng bằng `busEventId`.
 * - `types` lọc theo consumer; event bị lọc vẫn được ack không gọi handler.
 * - `stop()` ngắt kết nối chặn, chờ event đang xử lý xong rồi thôi. Entry đã đọc về mà chưa ack thì được giao lại như trên.
 */
export class RedisEventBus implements EventBus {
  private readonly stream: string;
  private readonly deadStream: string;
  private readonly retryBaseMs: number;
  private readonly retryCapMs: number;
  private readonly maxDeliveries: number;
  private readonly random: () => number;
  private readonly now: () => number;
  private readonly blockMs: number;
  private readonly retentionMs: number;
  private readonly maxEntries: number;
  private readonly trimOp: "=" | "~";
  private readonly onOverflow: NonNullable<RedisEventBusOptions["onOverflow"]>;
  private readonly overflowWarnIntervalMs: number;
  private readonly deadMaxLen: number;
  private readonly onDeadLetter: NonNullable<RedisEventBusOptions["onDeadLetter"]>;
  private overflowLost = 0;
  private overflowWarnedAt = Number.NEGATIVE_INFINITY;
  private readonly ownsRedis: boolean;
  private readonly active = new Map<string, EventBusHandle>();

  constructor(
    private readonly redis: SharedRedis,
    options: RedisEventBusOptions = {},
  ) {
    this.stream = options.stream ?? BUS_STREAM;
    this.deadStream = `${this.stream}:dead`;
    this.retryBaseMs = options.retryBaseMs ?? 30_000;
    this.retryCapMs = options.retryCapMs ?? 600_000;
    this.maxDeliveries = options.maxDeliveries ?? 5;
    this.random = options.random ?? Math.random;
    this.now = options.now ?? Date.now;
    this.blockMs = options.blockMs ?? 2000;
    this.retentionMs = options.retentionMs ?? 7 * 24 * 3_600_000;
    this.maxEntries = options.maxEntries ?? 500_000;
    this.trimOp = options.exactTrim ? "=" : "~";
    this.onOverflow =
      options.onOverflow ??
      ((i) =>
        console.warn(
          `[event-bus] ${i.stream} hit its safety ceiling of ${i.maxEntries} entries: ${i.removed} entries younger than the retention age were dropped (length now ${i.length})`,
        ));
    this.overflowWarnIntervalMs = options.overflowWarnIntervalMs ?? 60_000;
    this.deadMaxLen = options.deadMaxLen ?? 5000;
    this.onDeadLetter =
      options.onDeadLetter ??
      ((i) =>
        console.warn(
          `[event-bus] ${i.stream}/${i.group} entry ${i.entryId} dead-lettered after ${i.deliveries} deliveries: ${i.error}`,
        ));
    this.ownsRedis = options.ownsRedis ?? false;
  }

  async publish(event: BusEvent): Promise<void> {
    const fields = toStreamFields(event); // throws on an invalid event, nothing is published
    // Retention by age: XADD ... MINID drops entries older than `retentionMs`. XADD takes MAXLEN or MINID, never both, so the
    // safety ceiling is a separate XTRIM below, run only when XLEN says the stream is over it.
    const replies = await this.redis.client
      .pipeline()
      .xadd(
        this.stream,
        "MINID",
        this.trimOp,
        Math.max(0, this.now() - this.retentionMs),
        "*",
        "type",
        fields.type,
        "payload",
        fields.payload,
      )
      .xlen(this.stream)
      .exec();
    for (const [error] of replies ?? []) if (error) throw error;
    const length = Number(replies?.[1]?.[1] ?? 0);
    if (length > this.maxEntries) await this.enforceCeiling();
  }

  /** Cắt stream về `maxEntries` (MAXLEN) và báo nếu thật sự đã bỏ entry (entry chưa quá tuổi nên có thể chưa ai xử lý). */
  private async enforceCeiling(): Promise<void> {
    const { client } = this.redis;
    const removed = Number(
      this.trimOp === "="
        ? await client.xtrim(this.stream, "MAXLEN", "=", this.maxEntries)
        : await client.xtrim(this.stream, "MAXLEN", "~", this.maxEntries),
    );
    if (removed <= 0) return;
    this.overflowLost += removed;
    const now = this.now();
    if (now - this.overflowWarnedAt < this.overflowWarnIntervalMs) return;
    this.overflowWarnedAt = now;
    const lost = this.overflowLost;
    this.overflowLost = 0;
    this.onOverflow({
      stream: this.stream,
      maxEntries: this.maxEntries,
      removed: lost,
      length: Number(await this.redis.client.xlen(this.stream)),
    });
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

  /** Lấy một event pending đã quá `retryCapMs` idle (đồng hồ idle đã được dời theo hạn giao lại, xem {@link handleEntry}; của consumer này hay của consumer khác đã chết), hoặc null. */
  private async autoclaim(sub: EventBusSubscription): Promise<RawEntry | null> {
    let cursor = "0-0";
    do {
      const reply = (await this.redis.client.xautoclaim(
        this.stream,
        sub.group,
        sub.consumer,
        this.retryCapMs,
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
    } catch (error) {
      await this.fail(sub, entryId, fields, error);
      return;
    }
    await client.xack(this.stream, sub.group, entryId);
  }

  /**
   * Xử lý một lần giao thất bại (handler ném lỗi hoặc payload hỏng). Số lần giao đọc từ XPENDING (cột delivery count: XREADGROUP và
   * XAUTOCLAIM/XCLAIM không JUSTID tăng nó, XCLAIM JUSTID thì không).
   * - Đủ `maxDeliveries` lần: một MULTI ghi `<stream>:dead` (field gốc + `error`, `deliveries`, `failedAt`, `originalId`, `group`) và
   *   XACK entry ở stream chính, nên không có khoảnh khắc nào event vừa mất khỏi pending vừa chưa nằm ở stream lỗi.
   * - Chưa đủ: event ở lại pending và đồng hồ idle được dời bằng `XCLAIM ... IDLE (retryCapMs - delay) JUSTID`, với
   *   delay = fullJitterDelay(giao - 1, {retryBaseMs, retryCapMs}). XAUTOCLAIM có một ngưỡng min-idle chung = `retryCapMs`; entry có
   *   idle = cap - delay sẽ đạt ngưỡng đúng sau `delay` ms nữa (delay ≤ cap nên idle không âm). Hạn thử lại nằm ngay trong PEL,
   *   không có cấu trúc phụ để lệch trạng thái; consumer chết giữa chừng cũng chỉ làm event giao lại chậm (≤ cap), không mất.
   */
  private async fail(
    sub: EventBusSubscription,
    entryId: string,
    fields: Partial<Fields>,
    error: unknown,
  ): Promise<void> {
    const { client } = this.redis;
    const rows = (await client.xpending(this.stream, sub.group, entryId, entryId, 1)) as [
      string,
      string,
      number,
      number,
    ][];
    const deliveries = rows[0]?.[3];
    if (deliveries === undefined) return; // no longer pending (acked or taken by someone else): nothing to schedule
    if (deliveries >= this.maxDeliveries) {
      const message = (error instanceof Error ? `${error.name}: ${error.message}` : String(error)).slice(
        0,
        500,
      );
      const res = await client
        .multi()
        .xadd(
          this.deadStream,
          "MAXLEN",
          "~",
          this.deadMaxLen,
          "*",
          ...Object.entries(fields).flat(),
          "error",
          message,
          "deliveries",
          deliveries,
          "failedAt",
          this.now(),
          "originalId",
          entryId,
          "group",
          sub.group,
        )
        .xack(this.stream, sub.group, entryId)
        .exec();
      for (const [e] of res ?? []) if (e) throw e;
      this.onDeadLetter({ stream: this.stream, group: sub.group, entryId, deliveries, error: message });
      return;
    }
    const delay = fullJitterDelay(deliveries - 1, {
      baseMs: this.retryBaseMs,
      capMs: this.retryCapMs,
      random: this.random,
    });
    await client.xclaim(
      this.stream,
      sub.group,
      sub.consumer,
      0,
      entryId,
      "IDLE",
      this.retryCapMs - delay,
      "JUSTID",
    );
  }
}
