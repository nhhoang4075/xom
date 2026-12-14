import { schema } from "@xom/db";
import { and, eq, exists, isNotNull, isNull, lt, notExists, or, sql } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { chatImages, chatMessageImages, chatMessages, users } = schema;
const DAY_MS = 86_400_000;
const BATCH = 100;

export async function purgePrivateChatImages(deps: Pick<Deps, "db" | "clock" | "objectStore">) {
  const now = deps.clock.now().getTime();
  let purged = 0;
  for (;;) {
    const count = await deps.db.transaction(async (tx) => {
      const bound = tx
        .select({ id: chatMessageImages.chatImageId })
        .from(chatMessageImages)
        .where(eq(chatMessageImages.chatImageId, chatImages.id));
      const uploaderActive = tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, chatImages.uploaderId), isNull(users.deletedAt)));
      const peerActive = tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, chatImages.peerId), isNull(users.deletedAt)));
      const expiredBinding = tx
        .select({ id: chatMessageImages.chatImageId })
        .from(chatMessageImages)
        .leftJoin(chatMessages, eq(chatMessages.id, chatMessageImages.chatMessageId))
        .where(
          and(
            eq(chatMessageImages.chatImageId, chatImages.id),
            or(
              and(isNotNull(chatMessages.deletedAt), lt(chatMessages.deletedAt, new Date(now - 30 * DAY_MS))),
              and(
                eq(chatImages.channel, "zone"),
                lt(chatMessageImages.sentAt, new Date(now - 180 * DAY_MS)),
                isNull(chatMessages.deletedAt),
              ),
              and(eq(chatImages.channel, "dm"), or(notExists(uploaderActive), notExists(peerActive))),
              and(isNull(chatMessages.id), lt(chatMessageImages.sentAt, new Date(now - 30 * DAY_MS))),
            ),
          ),
        );
      const rows = await tx
        .select({ id: chatImages.id, objectKey: chatImages.objectKey })
        .from(chatImages)
        .where(
          or(exists(expiredBinding), and(lt(chatImages.createdAt, new Date(now - DAY_MS)), notExists(bound))),
        )
        .orderBy(sql`${chatImages.createdAt}, ${chatImages.id}`)
        .limit(BATCH)
        .for("update", { skipLocked: true });
      for (const row of rows) {
        await deps.objectStore.delete(row.objectKey);
        await deps.objectStore.delete(`chat-image-staging/${row.objectKey}`);
        await tx.delete(chatImages).where(eq(chatImages.id, row.id));
      }
      return rows.length;
    });
    purged += count;
    if (count < BATCH) return { purged };
  }
}
