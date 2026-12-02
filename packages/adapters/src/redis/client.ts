import { Redis } from "ioredis";

export type RedisClient = Redis;

export function createRedisClient(url: string): RedisClient {
  return new Redis(url, { maxRetriesPerRequest: null, lazyConnect: true });
}

export class SharedRedis {
  private current: RedisClient | null = null;
  private closed = false;

  constructor(readonly url: string) {}

  get client(): RedisClient {
    if (this.closed) throw new Error("Redis client is closed");
    this.current ??= createRedisClient(this.url);
    return this.current;
  }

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
