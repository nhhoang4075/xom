import { describe, expect, test } from "bun:test";
import type { UserTopicMessage } from "@xom/core/ports/user-topic";
import {
  createAdapters,
  createUserTopic,
  MemoryUserTopic,
  RedisUserTopic,
  type SharedRedis,
} from "#src/index.ts";

const message: UserTopicMessage = {
  type: "chat:message",
  chatMessage: {
    chatMessageId: Bun.randomUUIDv7(),
    channel: "dm",
    spaceId: null,
    zoneId: null,
    senderId: Bun.randomUUIDv7(),
    toUserId: Bun.randomUUIDv7(),
    text: "direct message",
    mentions: [],
    mentionAll: false,
    fileIds: [],
    chatImageIds: [],
    t: 1_765_443_600_000,
  },
};
const notificationMessage: UserTopicMessage = {
  type: "notification:created",
  notification: {
    notificationId: Bun.randomUUIDv7(),
    kind: "mention",
    data: { chatMessageId: Bun.randomUUIDv7(), channel: "space" },
    t: 1_765_443_600_000,
  },
  unreadCount: 1,
};

describe("UserTopic", () => {
  test("memory delivers the existing chat:message payload to every subscriber and stops per user", async () => {
    const topic = new MemoryUserTopic();
    const first: UserTopicMessage[] = [];
    const second: UserTopicMessage[] = [];
    const a = await topic.subscribe("user-a", (received) => first.push(received));
    const b = await topic.subscribe("user-a", (received) => second.push(received));
    await topic.publish("user-a", message);
    await topic.publish("user-a", notificationMessage);
    await topic.publish("user-b", message);
    expect(first).toEqual([message, notificationMessage]);
    expect(second).toEqual([message, notificationMessage]);
    expect(first[0]).not.toBe(message);
    expect(topic.subscriberCount("user-a")).toBe(2);
    await a.stop();
    expect(topic.subscriberCount("user-a")).toBe(1);
    await b.stop();
    await b.stop();
    expect(topic.subscriberCount("user-a")).toBe(0);
  });

  test("factory selects memory without Redis and Redis when configured", async () => {
    expect(createUserTopic({ APP_ENV: "test" })).toBeInstanceOf(MemoryUserTopic);
    expect(
      createAdapters({
        APP_ENV: "test",
        MAILER: "console",
        IDENTITY: "fake",
        OBJECT_STORE: "disk",
        OBJECT_STORE_SECRET: "s".repeat(32),
      }).userTopic,
    ).toBeInstanceOf(MemoryUserTopic);
    const redis = createUserTopic({ APP_ENV: "test", REDIS_URL: "redis://localhost:6379" });
    expect(redis).toBeInstanceOf(RedisUserTopic);
    await redis.close?.();
    expect(() => createUserTopic({ APP_ENV: "production" })).toThrow("USER_TOPIC");
    expect(() => createUserTopic({ APP_ENV: "production", USER_TOPIC: "memory" })).toThrow("only allowed");
  });

  test("Redis adapter uses pubsub:user:{userId} and unsubscribes after stop", async () => {
    const subscribed: string[] = [];
    const unsubscribed: string[] = [];
    const published: { channel: string; payload: string }[] = [];
    let onMessage: ((channel: string, payload: string) => void) | undefined;
    const subscriber = {
      on(_event: string, handler: (channel: string, payload: string) => void) {
        onMessage = handler;
      },
      async subscribe(channel: string) {
        subscribed.push(channel);
      },
      async unsubscribe(channel: string) {
        unsubscribed.push(channel);
      },
      async quit() {},
      disconnect() {},
    };
    const publisher = {
      duplicate: () => subscriber,
      async publish(channel: string, payload: string) {
        published.push({ channel, payload });
        onMessage?.(channel, payload);
      },
    };
    const redis = { client: publisher } as unknown as SharedRedis;
    const topic = new RedisUserTopic(redis);
    const received: UserTopicMessage[] = [];
    const handle = await topic.subscribe("user-a", (item) => received.push(item));
    await topic.publish("user-a", message);
    await topic.publish("user-a", notificationMessage);
    expect(subscribed).toEqual(["pubsub:user:user-a"]);
    expect(published).toEqual([
      { channel: "pubsub:user:user-a", payload: JSON.stringify(message) },
      { channel: "pubsub:user:user-a", payload: JSON.stringify(notificationMessage) },
    ]);
    expect(received).toEqual([message, notificationMessage]);
    await handle.stop();
    expect(unsubscribed).toEqual(["pubsub:user:user-a"]);
    await topic.close();
  });
});
