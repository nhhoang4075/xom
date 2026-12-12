import { schema } from "@xom/db";
import type { ServerMessage } from "@xom/protocol/realtime";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { chatMessages } = schema;

export type ChatMessage = Extract<ServerMessage, { type: "chat:message" }>["chatMessage"];

export function chatRow(spaceId: string, m: ChatMessage): typeof chatMessages.$inferInsert {
  const base = {
    id: m.chatMessageId,
    channel: m.channel,
    authorId: m.senderId,
    body: m.text,
    mentions: m.mentions,
    mentionAll: m.mentionAll,
    fileId: m.fileId,
    createdAt: new Date(m.t),
  } as const;
  if (m.channel === "dm") {
    const other = m.toUserId as string;
    const [low, high] = m.senderId < other ? [m.senderId, other] : [other, m.senderId];
    return { ...base, spaceId: null, zoneId: null, dmUserLow: low, dmUserHigh: high };
  }
  return { ...base, spaceId, zoneId: m.channel === "zone" ? m.zoneId : null };
}

export async function insertChatRows(
  db: Pick<Deps["db"], "insert">,
  rows: (typeof chatMessages.$inferInsert)[],
): Promise<void> {
  await db.insert(chatMessages).values(rows).onConflictDoNothing();
}

export async function loadZoneHistory(
  deps: Pick<Deps, "db">,
  spaceId: string,
  zoneId: string,
  now: number,
): Promise<ChatMessage[]> {
  const rows = await deps.db
    .select()
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.channel, "zone"),
        eq(chatMessages.spaceId, spaceId),
        eq(chatMessages.zoneId, zoneId),
        isNull(chatMessages.deletedAt),
        gt(chatMessages.createdAt, new Date(now - 24 * 3600_000)),
      ),
    )
    .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
    .limit(50);
  return rows.reverse().map((r) => ({
    chatMessageId: r.id,
    channel: "zone" as const,
    spaceId: r.spaceId,
    zoneId: r.zoneId,
    senderId: r.authorId,
    toUserId: null,
    text: r.body,
    mentions: r.mentions,
    mentionAll: r.mentionAll,
    fileId: r.fileId,
    t: r.createdAt.getTime(),
  }));
}
