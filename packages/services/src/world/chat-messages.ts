import { can } from "@xom/core/rules";
import { schema } from "@xom/db";
import { CHAT_IMAGE_CONTENT_TYPES } from "@xom/protocol";
import { and, desc, eq, gt, isNull, notExists } from "drizzle-orm";
import { type ChatMessage, chatRow } from "#src/chat/chat-row.ts";
import { findFile } from "#src/files/file-access.ts";
import type { Deps } from "#src/shared/deps.ts";
import { getRole } from "#src/spaces/spaces.ts";

const { chatMessageFiles, chatMessageImages, chatMessages } = schema;

export { type ChatMessage, chatRow } from "#src/chat/chat-row.ts";

export async function insertChatRows(
  db: Pick<Deps["db"], "insert">,
  rows: readonly { spaceId: string; message: ChatMessage }[],
): Promise<void> {
  if (!rows.length) return;
  const inserted = await db
    .insert(chatMessages)
    .values(rows.map(({ spaceId, message }) => chatRow(spaceId, message)))
    .onConflictDoNothing()
    .returning({ id: chatMessages.id });
  const messages = new Map(rows.map(({ message }) => [message.chatMessageId, message]));
  const attachments = inserted.flatMap(({ id }) =>
    (messages.get(id)?.fileIds ?? []).map((fileId, position) => ({
      chatMessageId: id,
      position,
      fileId,
    })),
  );
  if (attachments.length) await db.insert(chatMessageFiles).values(attachments).onConflictDoNothing();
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
        notExists(
          deps.db
            .select({ id: chatMessageImages.chatMessageId })
            .from(chatMessageImages)
            .where(eq(chatMessageImages.chatMessageId, chatMessages.id)),
        ),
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
    fileIds: [],
    chatImageIds: [],
    t: r.createdAt.getTime(),
  }));
}

export async function canAttachChatImages(
  deps: Pick<Deps, "db">,
  spaceId: string,
  actorId: string,
  fileIds: readonly string[],
): Promise<boolean> {
  if (fileIds.length > 5 || new Set(fileIds).size !== fileIds.length) return false;
  const allowed = await Promise.all(
    fileIds.map(async (fileId) => {
      const file = await findFile(deps, fileId);
      if (
        !file ||
        file.spaceId !== spaceId ||
        file.uploadedBy !== actorId ||
        file.zoneId !== null ||
        file.source !== "chat" ||
        !file.completedAt ||
        file.deletedAt ||
        !(CHAT_IMAGE_CONTENT_TYPES as readonly string[]).includes(file.mime)
      )
        return false;
      const role = await getRole(deps, spaceId, actorId);
      return role !== null && can(role, "file.upload");
    }),
  );
  return allowed.every(Boolean);
}

export async function canAttachChatImage(
  deps: Pick<Deps, "db">,
  spaceId: string,
  actorId: string,
  fileId: string,
): Promise<boolean> {
  return canAttachChatImages(deps, spaceId, actorId, [fileId]);
}
