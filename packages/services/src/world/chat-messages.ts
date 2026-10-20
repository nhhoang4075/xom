/** Bảng `chat_messages` phía world: ghi tin từ fact và nạp lịch sử zone. */
import { schema } from "@xom/db";
import type { ServerMessage } from "@xom/protocol/realtime";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { chatMessages } = schema;

/** Tin chat như `chat:message` gửi cho client. */
export type ChatMessage = Extract<ServerMessage, { type: "chat:message" }>["chatMessage"];

/** Dòng `chat_messages` dựng từ một tin chat; `dm` lưu cặp người dùng theo thứ tự (thấp, cao). */
export function chatRow(spaceId: string, m: ChatMessage): typeof chatMessages.$inferInsert {
  const base = {
    id: m.chatMessageId,
    channel: m.channel,
    authorId: m.senderId,
    body: m.text,
    fileId: m.fileId,
    createdAt: new Date(m.t),
  } as const;
  if (m.channel === "dm") {
    const other = m.toUserId as string;
    // uuid ordering in Postgres is bytewise, same as lexicographic order of lowercase hex
    const [low, high] = m.senderId < other ? [m.senderId, other] : [other, m.senderId];
    return { ...base, spaceId: null, zoneId: null, dmUserLow: low, dmUserHigh: high };
  }
  return { ...base, spaceId, zoneId: m.channel === "zone" ? m.zoneId : null };
}

/** Ghi các dòng chat, bỏ qua dòng trùng id. */
export async function insertChatRows(
  db: Pick<Deps["db"], "insert">,
  rows: (typeof chatMessages.$inferInsert)[],
): Promise<void> {
  await db.insert(chatMessages).values(rows).onConflictDoNothing();
}

/** Nạp tối đa 50 tin chat của zone trong 24 giờ qua (spec/04 §8), cũ trước mới sau, để `SpaceSim` gửi `chat:history` cho người mới vào. */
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
    fileId: r.fileId,
    t: r.createdAt.getTime(),
  }));
}
