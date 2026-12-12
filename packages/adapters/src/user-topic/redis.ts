import type {
  UserTopic,
  UserTopicHandle,
  UserTopicHandler,
  UserTopicMessage,
} from "@xom/core/ports/user-topic";
import { ServerMessage } from "@xom/protocol/realtime";
import type { RedisClient, SharedRedis } from "#src/redis/client.ts";

type Subscription = {
  handlers: Set<UserTopicHandler>;
  subscribed: boolean;
  tail: Promise<void>;
};

export class RedisUserTopic implements UserTopic {
  private readonly subscriptions = new Map<string, Subscription>();
  private subscriber: RedisClient | undefined;
  private closed = false;

  constructor(
    private readonly redis: SharedRedis,
    private readonly ownsRedis = false,
  ) {}

  async publish(userId: string, message: UserTopicMessage): Promise<void> {
    if (this.closed) throw new Error("User topic is closed");
    const parsed = ServerMessage.parse(message);
    if (parsed.type !== "chat:message" && parsed.type !== "notification:created")
      throw new Error("unsupported UserTopic message");
    await this.redis.client.publish(`pubsub:user:${userId}`, JSON.stringify(parsed));
  }

  async subscribe(userId: string, handler: UserTopicHandler): Promise<UserTopicHandle> {
    if (this.closed) throw new Error("User topic is closed");
    let subscription = this.subscriptions.get(userId);
    if (!subscription) {
      subscription = { handlers: new Set(), subscribed: false, tail: Promise.resolve() };
      this.subscriptions.set(userId, subscription);
    }
    subscription.handlers.add(handler);
    const current = subscription;
    const ready = this.schedule(userId, current);
    try {
      await ready;
    } catch (err) {
      current.handlers.delete(handler);
      await this.schedule(userId, current);
      throw err;
    }
    let stopped = false;
    return {
      stop: async () => {
        if (stopped) return;
        stopped = true;
        current.handlers.delete(handler);
        await this.schedule(userId, current);
      },
    };
  }

  private schedule(userId: string, subscription: Subscription): Promise<void> {
    const task = subscription.tail.then(async () => {
      if (subscription.handlers.size > 0 && !subscription.subscribed) {
        await this.getSubscriber().subscribe(`pubsub:user:${userId}`);
        subscription.subscribed = true;
      } else if (subscription.handlers.size === 0 && subscription.subscribed) {
        await this.getSubscriber().unsubscribe(`pubsub:user:${userId}`);
        subscription.subscribed = false;
      }
      if (subscription.handlers.size === 0 && this.subscriptions.get(userId) === subscription)
        this.subscriptions.delete(userId);
    });
    subscription.tail = task.catch(() => {});
    return task;
  }

  private getSubscriber(): RedisClient {
    if (!this.subscriber) {
      const subscriber = this.redis.client.duplicate();
      subscriber.on("message", (channel, payload) => {
        const userId = channel.slice("pubsub:user:".length);
        const handlers = this.subscriptions.get(userId)?.handlers;
        if (!handlers?.size) return;
        let parsed: ReturnType<typeof ServerMessage.safeParse>;
        try {
          parsed = ServerMessage.safeParse(JSON.parse(payload));
        } catch {
          return;
        }
        if (!parsed.success) return;
        if (parsed.data.type !== "chat:message" && parsed.data.type !== "notification:created") return;
        for (const handler of handlers) {
          try {
            handler(parsed.data);
          } catch {
            console.error("user topic handler failed");
          }
        }
      });
      this.subscriber = subscriber;
    }
    return this.subscriber;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await Promise.all([...this.subscriptions.values()].map((subscription) => subscription.tail));
    const subscriber = this.subscriber;
    this.subscriber = undefined;
    if (subscriber) {
      if (subscriber.status === "wait" || subscriber.status === "end") {
        subscriber.disconnect();
      } else {
        try {
          await subscriber.quit();
        } catch {
          subscriber.disconnect();
        }
      }
    }
    this.subscriptions.clear();
    if (this.ownsRedis) await this.redis.close();
  }
}
