import type { ServerMessage } from "@xom/protocol/realtime";

export type UserTopicMessage = Extract<ServerMessage, { type: "chat:message" | "notification:created" }>;

export type UserTopicHandler = (message: UserTopicMessage) => void;

export type UserTopicHandle = {
  stop(): Promise<void>;
};

export interface UserTopic {
  publish(userId: string, message: UserTopicMessage): Promise<void>;
  subscribe(userId: string, handler: UserTopicHandler): Promise<UserTopicHandle>;
}
