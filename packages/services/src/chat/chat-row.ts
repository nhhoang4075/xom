import type { schema } from "@xom/db";
import type { ServerMessage } from "@xom/protocol/realtime";

export type ChatMessage = Extract<ServerMessage, { type: "chat:message" }>["chatMessage"];

export function chatRow(spaceId: string, m: ChatMessage): typeof schema.chatMessages.$inferInsert {
  const base = {
    id: m.chatMessageId,
    channel: m.channel,
    authorId: m.senderId,
    body: m.text,
    mentions: m.mentions,
    mentionAll: m.mentionAll,
    fileId: m.fileId,
    chatImageId: m.chatImageId ?? null,
    createdAt: new Date(m.t),
  } as const;
  if (m.channel === "dm") {
    const other = m.toUserId as string;
    const [low, high] = m.senderId < other ? [m.senderId, other] : [other, m.senderId];
    return { ...base, spaceId: null, zoneId: null, dmUserLow: low, dmUserHigh: high };
  }
  return { ...base, spaceId, zoneId: m.channel === "zone" ? m.zoneId : null };
}
