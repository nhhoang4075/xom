import type { ChatListMessage } from "#src/lib/chat/chat-list-types.ts";

export const GROUP_WINDOW_MS = 2 * 60 * 1000;

export type GroupedMessage = ChatListMessage & { startsGroup: boolean; endsGroup: boolean };

function continues(previous: ChatListMessage | undefined, message: ChatListMessage): boolean {
  return (
    previous !== undefined &&
    previous.senderId === message.senderId &&
    !previous.deleted &&
    !message.deleted &&
    (previous.sentAt === null ||
      message.sentAt === null ||
      message.sentAt - previous.sentAt < GROUP_WINDOW_MS)
  );
}

export function groupMessages(messages: readonly ChatListMessage[]): GroupedMessage[] {
  return messages.map((message, index) => {
    const next = messages[index + 1];
    return {
      ...message,
      startsGroup: !continues(messages[index - 1], message),
      endsGroup: next === undefined || !continues(message, next),
    };
  });
}
