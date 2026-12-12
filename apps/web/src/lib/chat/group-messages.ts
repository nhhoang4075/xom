import type { ChatListMessage } from "#src/lib/chat/chat-list-types.ts";

export const GROUP_WINDOW_MS = 2 * 60 * 1000;

export type GroupedMessage = ChatListMessage & { startsGroup: boolean };

export function groupMessages(messages: readonly ChatListMessage[]): GroupedMessage[] {
  return messages.map((message, index) => {
    const previous = messages[index - 1];
    const continues =
      previous !== undefined &&
      previous.senderId === message.senderId &&
      !previous.deleted &&
      !message.deleted &&
      (previous.sentAt === null ||
        message.sentAt === null ||
        message.sentAt - previous.sentAt < GROUP_WINDOW_MS);
    return { ...message, startsGroup: !continues };
  });
}
