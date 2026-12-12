import type {
  UserTopic,
  UserTopicHandle,
  UserTopicHandler,
  UserTopicMessage,
} from "@xom/core/ports/user-topic";
import { ChatMessageMsg } from "@xom/protocol/realtime";

export class MemoryUserTopic implements UserTopic {
  private readonly handlers = new Map<string, Set<UserTopicHandler>>();

  async publish(userId: string, message: UserTopicMessage): Promise<void> {
    const payload = JSON.stringify(ChatMessageMsg.parse(message));
    for (const handler of this.handlers.get(userId) ?? []) handler(ChatMessageMsg.parse(JSON.parse(payload)));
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
