import {
  BUS_RETENTION_MS,
  type EventBus,
  type EventBusHandle,
  type EventBusHandler,
  type EventBusPublishOptions,
  type EventBusSubscription,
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

export type RedisEventBusOptions = {
  stream?: string;
  retryBaseMs?: number;
  retryCapMs?: number;
  maxDeliveries?: number;
  random?: () => number;
  now?: () => number;
  blockMs?: number;
  sleepWhenIdle?: boolean;
  retentionMs?: number;
  maxEntries?: number;
  exactTrim?: boolean;
  onOverflow?: (info: { stream: string; maxEntries: number; removed: number; length: number }) => void;
  overflowWarnIntervalMs?: number;
  deadMaxLen?: number;
  onDeadLetter?: (info: {
    stream: string;
    group: string;
    entryId: string;
    deliveries: number;
    error: string;
  }) => void;
  ownsRedis?: boolean;
};

type Fields = { type: string; payload: string };

const PUBLISH_ONCE_LUA = `
if redis.call("SET", KEYS[2], "1", "NX", "PX", ARGV[5]) then
  local appended = redis.pcall("XADD", KEYS[1], "MINID", ARGV[1], ARGV[2], "*", "type", ARGV[3], "payload", ARGV[4])
  if type(appended) == "table" and appended.err then
    redis.call("DEL", KEYS[2])
    return appended
  end
end
return redis.call("XLEN", KEYS[1])
`;

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function toFields(flat: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i + 1 < flat.length; i += 2) out[flat[i] as string] = flat[i + 1] as string;
  return out;
}

type RawEntry = [id: string, flat: string[] | null];

export class RedisEventBus implements EventBus {
  private readonly stream: string;
  private readonly deadStream: string;
  private readonly retryBaseMs: number;
  private readonly retryCapMs: number;
  private readonly maxDeliveries: number;
  private readonly random: () => number;
  private readonly now: () => number;
  private readonly blockMs: number;
  private readonly sleepWhenIdle: boolean;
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
    this.sleepWhenIdle = options.sleepWhenIdle ?? false;
    this.retentionMs = options.retentionMs ?? BUS_RETENTION_MS;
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

  async publish(event: BusEvent, options?: EventBusPublishOptions): Promise<void> {
    const fields = toStreamFields(event);
    const minimumId = Math.max(0, this.now() - this.retentionMs);
    const length = options?.deduplicate
      ? await this.appendOnce(options.deduplicationKey ?? event.busEventId, fields, minimumId)
      : await this.append(fields, minimumId);
    if (length > this.maxEntries) await this.enforceCeiling();
  }

  private async append(fields: Fields, minimumId: number): Promise<number> {
    const replies = await this.redis.client
      .pipeline()
      .xadd(this.stream, "MINID", this.trimOp, minimumId, "*", "type", fields.type, "payload", fields.payload)
      .xlen(this.stream)
      .exec();
    for (const [error] of replies ?? []) if (error) throw error;
    return Number(replies?.[1]?.[1] ?? 0);
  }

  private async appendOnce(busEventId: string, fields: Fields, minimumId: number): Promise<number> {
    return Number(
      await this.redis.client.eval(
        PUBLISH_ONCE_LUA,
        2,
        this.stream,
        `${this.stream}:published:${busEventId}`,
        this.trimOp,
        minimumId,
        fields.type,
        fields.payload,
        Math.max(1, this.retentionMs),
      ),
    );
  }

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
    let currentReader = reader;
    let cancelRetryWake = () => {};
    const loop = this.run(
      sub,
      handler,
      () => currentReader,
      (nextReader) => {
        currentReader = nextReader;
      },
      (cancel) => {
        cancelRetryWake = cancel;
      },
      () => stopped,
    );
    let stopping: Promise<void> | null = null;
    const handle: EventBusHandle = {
      stop: () => {
        stopping ??= (async () => {
          stopped = true;
          cancelRetryWake();
          currentReader.disconnect();
          await loop;
          this.active.delete(id);
        })();
        return stopping;
      },
    };
    this.active.set(id, handle);
    return handle;
  }

  async close(): Promise<void> {
    await Promise.all([...this.active.values()].map((h) => h.stop()));
    if (this.ownsRedis) await this.redis.close();
  }

  private async run(
    sub: EventBusSubscription,
    handler: EventBusHandler,
    getReader: () => RedisClient,
    setReader: (reader: RedisClient) => void,
    setCancelRetryWake: (cancel: () => void) => void,
    isStopped: () => boolean,
  ): Promise<void> {
    let retryWake: ReturnType<typeof setTimeout> | undefined;
    let retryWakeRequested = false;
    let retryWakeInterruptedRead = false;
    let readPending = false;
    let pendingKnown = false;
    let hasPending = false;
    const clearRetryWake = () => {
      if (retryWake) clearTimeout(retryWake);
      retryWake = undefined;
    };
    setCancelRetryWake(clearRetryWake);
    const refreshPending = async () => {
      const summary = (await this.redis.client.xpending(this.stream, sub.group)) as [number, ...unknown[]];
      pendingKnown = true;
      hasPending = Number(summary[0] ?? 0) > 0;
      if (!hasPending) clearRetryWake();
    };
    const scheduleRetryWake = () => {
      if (retryWake || isStopped()) return;
      retryWake = setTimeout(
        () => {
          retryWake = undefined;
          retryWakeRequested = true;
          if (readPending) {
            retryWakeInterruptedRead = true;
            getReader().disconnect();
          }
        },
        Math.max(1, this.blockMs),
      );
    };
    try {
      while (!isStopped()) {
        if (retryWakeRequested) {
          retryWakeRequested = false;
          const oldReader = getReader();
          if (!retryWakeInterruptedRead) oldReader.disconnect();
          retryWakeInterruptedRead = false;
          const nextReader = this.redis.client.duplicate();
          setReader(nextReader);
        }
        try {
          const entry = await this.autoclaim(sub);
          if (entry) {
            await this.handleEntry(sub, handler, entry);
            if (this.sleepWhenIdle) await refreshPending();
            continue;
          }
          if (this.sleepWhenIdle) {
            if (!pendingKnown) await refreshPending();
            if (hasPending) scheduleRetryWake();
          }
          readPending = true;
          const nextEntry = await this.read(sub, getReader());
          readPending = false;
          clearRetryWake();
          if (nextEntry) {
            await this.handleEntry(sub, handler, nextEntry);
            if (this.sleepWhenIdle) await refreshPending();
          }
        } catch {
          readPending = false;
          if (isStopped()) break;
          if (retryWakeInterruptedRead || retryWakeRequested) continue;
          if (this.sleepWhenIdle) pendingKnown = false;
          await pause(Math.min(this.blockMs, 200));
        }
      }
    } finally {
      clearRetryWake();
      getReader().disconnect();
    }
  }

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

  private async read(sub: EventBusSubscription, reader: RedisClient): Promise<RawEntry | null> {
    const reply = (await reader.xreadgroup(
      "GROUP",
      sub.group,
      sub.consumer,
      "COUNT",
      1,
      "BLOCK",
      this.sleepWhenIdle ? 0 : this.blockMs,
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
      await client.xack(this.stream, sub.group, entryId);
      return;
    }
    const fields = toFields(flat) as Partial<Fields>;
    try {
      if (!sub.types || sub.types.includes(fields.type as BusEventType)) {
        await handler(parseStreamFields({ payload: fields.payload ?? "" }));
      }
    } catch (error) {
      await this.fail(sub, entryId, fields, error);
      return;
    }
    await client.xack(this.stream, sub.group, entryId);
  }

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
    if (deliveries === undefined) return;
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
