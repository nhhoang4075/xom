import type {
  UserTopic,
  UserTopicHandle,
  UserTopicHandler,
  UserTopicMessage,
} from "@xom/core/ports/user-topic";
import { ServerMessage } from "@xom/protocol/realtime";

function parseUserTopicMessage(value: unknown): UserTopicMessage {
  const message = ServerMessage.parse(value);
  if (message.type !== "chat:message" && message.type !== "notification:created")
    throw new Error("unsupported UserTopic message");
  return message;
}

export class MemoryUserTopic implements UserTopic {
  private readonly handlers = new Map<string, Set<UserTopicHandler>>();

  async publish(userId: string, message: UserTopicMessage): Promise<void> {
    const payload = JSON.stringify(parseUserTopicMessage(message));
    for (const handler of this.handlers.get(userId) ?? [])
      handler(parseUserTopicMessage(JSON.parse(payload)));
  }

  async subscribe(userId: string, handler: UserTopicHandler): Promise<UserTopicHandle> {
    let handlers = this.handlers.get(userId);
    if (!handlers) {
      handlers = new Set();
      this.handlers.set(userId, handlers);
    }
    handlers.add(handler);
    let stopped = false;
    return {
      stop: async () => {
        if (stopped) return;
        stopped = true;
        handlers.delete(handler);
        if (handlers.size === 0 && this.handlers.get(userId) === handlers) this.handlers.delete(userId);
      },
    };
  }

  subscriberCount(userId: string): number {
    return this.handlers.get(userId)?.size ?? 0;
  }
}
