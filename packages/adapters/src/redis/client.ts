import { Redis } from "ioredis";

/** Client `ioredis` dùng chung cho EventBus, JobQueue và RateLimiter (spec/03 §4: cả ba cùng một Redis). */
export type RedisClient = Redis;

/**
 * Tạo client ioredis từ `REDIS_URL`. `maxRetriesPerRequest: null` là điều kiện của BullMQ (worker chặn chờ job), và cũng hợp với
 * XREADGROUP BLOCK; `lazyConnect` để dựng adapter không mở kết nối cho tới lệnh đầu tiên.
 */
export function createRedisClient(url: string): RedisClient {
  return new Redis(url, { maxRetriesPerRequest: null, lazyConnect: true });
}

/**
 * Giữ MỘT client dùng chung cho mọi adapter Redis của một tiến trình, và đóng nó đúng một lần khi app tắt.
 * Adapter cần kết nối chặn riêng (XREADGROUP BLOCK, worker BullMQ) gọi `client.duplicate()` thay vì tạo kết nối từ URL.
 */
export class SharedRedis {
  private current: RedisClient | null = null;
  private closed = false;

  constructor(readonly url: string) {}

  /** Client dùng chung, tạo ở lần gọi đầu. Ném lỗi nếu đã đóng. */
  get client(): RedisClient {
    if (this.closed) throw new Error("Redis client is closed");
    this.current ??= createRedisClient(this.url);
    return this.current;
  }

  /** Đóng client dùng chung (chờ lệnh đang chạy xong rồi QUIT). Gọi nhiều lần vẫn an toàn. */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    const client = this.current;
    this.current = null;
    if (!client) return;
    if (client.status === "wait" || client.status === "end") {
      client.disconnect();
      return;
    }
    try {
      await client.quit();
    } catch {
      client.disconnect();
    }
  }
}
