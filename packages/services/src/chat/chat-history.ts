import { can, canEnterPrivateZone, type Role } from "@xom/core/rules";
import { type DbOrTx, schema } from "@xom/db";
import type { ChatMessageV2Dto, DmThreadV2 } from "@xom/protocol";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import { and, asc, desc, eq, exists, inArray, isNull, notExists, or, sql } from "drizzle-orm";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, forbidden, notFound } from "#src/shared/errors.ts";
import { getRole, requireMember } from "#src/spaces/spaces.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { chatMessageFiles, chatMessageImages, chatMessages, users, zones, zoneAccess } = schema;
type ChatRow = typeof chatMessages.$inferSelect;

type ChatAttachments = { fileIds: string[]; chatImageIds: string[] };

async function loadChatAttachments(
  deps: Pick<Deps, "db">,
  actorId: string,
  chatMessageIds: readonly string[],
) {
  const attachments = new Map<string, ChatAttachments>();
  if (!chatMessageIds.length) return attachments;
  const [fileRows, imageRows] = await Promise.all([
    deps.db
      .select({ chatMessageId: chatMessageFiles.chatMessageId, fileId: chatMessageFiles.fileId })
      .from(chatMessageFiles)
      .where(inArray(chatMessageFiles.chatMessageId, [...chatMessageIds]))
      .orderBy(asc(chatMessageFiles.position)),
    deps.db
      .select({
        chatMessageId: chatMessageImages.chatMessageId,
        chatImageId: chatMessageImages.chatImageId,
      })
      .from(chatMessageImages)
      .where(
        and(
          inArray(chatMessageImages.chatMessageId, [...chatMessageIds]),
          sql`${actorId}::uuid = ANY(${chatMessageImages.recipientIds})`,
        ),
      )
      .orderBy(asc(chatMessageImages.position)),
  ]);
  for (const row of fileRows) {
    const value = attachments.get(row.chatMessageId) ?? { fileIds: [], chatImageIds: [] };
    value.fileIds.push(row.fileId);
    attachments.set(row.chatMessageId, value);
  }
  for (const row of imageRows) {
    const value = attachments.get(row.chatMessageId) ?? { fileIds: [], chatImageIds: [] };
    value.chatImageIds.push(row.chatImageId);
    attachments.set(row.chatMessageId, value);
  }
  return attachments;
}

async function loadSenders(deps: Pick<Deps, "db">, userIds: string[]) {
  const unique = [...new Set(userIds)];
  if (!unique.length) return new Map<string, ReturnType<typeof toUserSummary>>();
  const rows = await deps.db.select().from(users).where(inArray(users.id, unique));
  return new Map(rows.map((u) => [u.id, toUserSummary(u)]));
}

function toChatMessageDto(
  row: ChatRow,
  senders: Map<string, ReturnType<typeof toUserSummary>>,
  attachments: ChatAttachments = { fileIds: [], chatImageIds: [] },
): ChatMessageV2Dto {
  const sender = senders.get(row.authorId);
  if (!sender) throw notFound("Không tìm thấy người gửi.");
  const toUserId =
    row.channel === "dm" ? (row.dmUserLow === row.authorId ? row.dmUserHigh : row.dmUserLow) : null;
  return {
    chatMessageId: row.id,
    channel: row.channel,
    spaceId: row.spaceId,
    zoneId: row.zoneId,
    sender,
    toUserId,
    text: row.body,
    mentions: row.mentions,
    mentionAll: row.mentionAll,
    fileIds: attachments.fileIds,
    chatImageIds: attachments.chatImageIds,
    createdAt: row.createdAt.toISOString(),
  };
}

async function requireZoneChat(
  deps: Pick<Deps, "db">,
  actorId: string,
  role: Role,
  spaceId: string,
  zoneId: string,
): Promise<void> {
  const [zone] = await deps.db
    .select({ id: zones.id, privacy: zones.privacy })
    .from(zones)
    .where(and(eq(zones.id, zoneId), eq(zones.spaceId, spaceId)))
    .limit(1);
  if (!zone) throw notFound("Không tìm thấy phòng.");
  if (zone.privacy === "private" && !canEnterPrivateZone(role, false)) {
    const [access] = await deps.db
      .select({ userId: zoneAccess.userId })
      .from(zoneAccess)
      .where(and(eq(zoneAccess.zoneId, zone.id), eq(zoneAccess.userId, actorId)))
      .limit(1);
    if (!canEnterPrivateZone(role, !!access)) throw forbidden("Bạn không có quyền xem chat phòng này.");
  }
}

export async function findVisibleChatMessage(
  deps: Pick<Deps, "db">,
  viewerId: string,
  chatMessageId: string,
): Promise<ChatRow> {
  const [row] = await deps.db
    .select()
    .from(chatMessages)
    .where(and(eq(chatMessages.id, chatMessageId), isNull(chatMessages.deletedAt)))
    .limit(1);
  if (!row) throw notFound("Không tìm thấy tin nhắn.");
  if (row.channel === "dm") {
    if (viewerId !== row.dmUserLow && viewerId !== row.dmUserHigh) throw notFound("Không tìm thấy tin nhắn.");
    return row;
  }
  const role = row.spaceId ? await getRole(deps, row.spaceId, viewerId) : null;
  if (!row.spaceId || !role) throw notFound("Không tìm thấy tin nhắn.");
  if (row.zoneId) await requireZoneChat(deps, viewerId, role, row.spaceId, row.zoneId);
  return row;
}

export async function listSpaceChat(
  deps: { db: Deps["db"]; config: Pick<Deps["config"], "cursorSecret"> },
  actorId: string,
  spaceId: string,
  query: {
    channel: "space" | "zone";
    zoneId?: string | undefined;
    cursor?: string | undefined;
    limit: number;
  },
): Promise<{ items: ChatMessageV2Dto[]; nextCursor: string | null }> {
  const { role } = await requireMember(deps, spaceId, actorId);

  if (query.channel === "zone") {
    if (!query.zoneId) {
      throw new AppError("validation_failed", "Cần chọn phòng khi xem lịch sử chat phòng.");
    }
    await requireZoneChat(deps, actorId, role, spaceId, query.zoneId);
  }

  const after = query.cursor
    ? await decodeCursor(deps.config.cursorSecret, "space_chat", query.cursor)
    : null;

  const rows = await deps.db
    .select({
      row: chatMessages,
      createdAtRaw: sql<string>`${chatMessages.createdAt}::text`,
    })
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.channel, query.channel),
        eq(chatMessages.spaceId, spaceId),
        query.channel === "zone" && query.zoneId
          ? eq(chatMessages.zoneId, query.zoneId)
          : isNull(chatMessages.zoneId),
        isNull(chatMessages.deletedAt),
        or(
          notExists(
            deps.db
              .select({ chatMessageId: chatMessageImages.chatMessageId })
              .from(chatMessageImages)
              .where(eq(chatMessageImages.chatMessageId, chatMessages.id)),
          ),
          exists(
            deps.db
              .select({ chatMessageId: chatMessageImages.chatMessageId })
              .from(chatMessageImages)
              .where(
                and(
                  eq(chatMessageImages.chatMessageId, chatMessages.id),
                  sql`${actorId}::uuid = ANY(${chatMessageImages.recipientIds})`,
                ),
              ),
          ),
        ),
        after
          ? sql`(${chatMessages.createdAt}, ${chatMessages.id}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
    .limit(query.limit + 1);

  const pageRows = rows.slice(0, query.limit);
  const senders = await loadSenders(
    deps,
    pageRows.map((r) => r.row.authorId),
  );
  const attachments = await loadChatAttachments(
    deps,
    actorId,
    pageRows.map((r) => r.row.id),
  );
  const items = pageRows.map(({ row }) => toChatMessageDto(row, senders, attachments.get(row.id)));
  const last = pageRows.at(-1);
  const nextCursor =
    rows.length > query.limit && last
      ? await encodeCursor(deps.config.cursorSecret, "space_chat", {
          sortKey: last.createdAtRaw,
          id: last.row.id,
        })
      : null;

  return { items, nextCursor };
}

export async function listDmThreads(
  deps: { db: Deps["db"]; config: Pick<Deps["config"], "cursorSecret"> },
  actorId: string,
  query: { cursor?: string | undefined; limit: number },
): Promise<{ items: DmThreadV2[]; nextCursor: string | null }> {
  const after = query.cursor
    ? await decodeCursor(deps.config.cursorSecret, "dm_threads", query.cursor)
    : null;

  const latest = deps.db.$with("latest_dm").as(
    deps.db
      .selectDistinctOn([chatMessages.dmUserLow, chatMessages.dmUserHigh], {
        id: chatMessages.id,
        channel: chatMessages.channel,
        spaceId: chatMessages.spaceId,
        zoneId: chatMessages.zoneId,
        dmUserLow: chatMessages.dmUserLow,
        dmUserHigh: chatMessages.dmUserHigh,
        authorId: chatMessages.authorId,
        body: chatMessages.body,
        mentions: chatMessages.mentions,
        mentionAll: chatMessages.mentionAll,
        editedAt: chatMessages.editedAt,
        deletedAt: chatMessages.deletedAt,
        createdAt: chatMessages.createdAt,
        createdAtRaw: sql<string>`${chatMessages.createdAt}::text`.as("created_at_raw"),
      })
      .from(chatMessages)
      .where(
        and(
          eq(chatMessages.channel, "dm"),
          isNull(chatMessages.deletedAt),
          or(eq(chatMessages.dmUserLow, actorId), eq(chatMessages.dmUserHigh, actorId)),
        ),
      )
      .orderBy(
        asc(chatMessages.dmUserLow),
        asc(chatMessages.dmUserHigh),
        desc(chatMessages.createdAt),
        desc(chatMessages.id),
      ),
  );

  const rows = await deps.db
    .with(latest)
    .select()
    .from(latest)
    .where(
      after
        ? sql`(${latest.createdAt}, ${latest.id}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
        : undefined,
    )
    .orderBy(desc(latest.createdAt), desc(latest.id))
    .limit(query.limit + 1);

  const pageRows = rows.slice(0, query.limit);
  const userIds: string[] = [];
  for (const r of pageRows) {
    userIds.push(r.authorId);
    const otherId = r.dmUserLow === actorId ? r.dmUserHigh : r.dmUserLow;
    if (otherId) userIds.push(otherId);
  }
  const userMap = await loadSenders(deps, userIds);
  const attachments = await loadChatAttachments(
    deps,
    actorId,
    pageRows.map((row) => row.id),
  );

  const items: DmThreadV2[] = pageRows.map((r) => {
    const otherId = r.dmUserLow === actorId ? r.dmUserHigh : r.dmUserLow;
    const withUser = otherId ? userMap.get(otherId) : undefined;
    if (!withUser) throw notFound("Không tìm thấy người dùng.");
    return {
      withUser,
      lastMessage: toChatMessageDto(r, userMap, attachments.get(r.id)),
      unreadCount: 0,
    };
  });

  const last = pageRows.at(-1);
  const nextCursor =
    rows.length > query.limit && last
      ? await encodeCursor(deps.config.cursorSecret, "dm_threads", {
          sortKey: last.createdAtRaw,
          id: last.id,
        })
      : null;

  return { items, nextCursor };
}

export async function listDmMessages(
  deps: { db: Deps["db"]; config: Pick<Deps["config"], "cursorSecret"> },
  actorId: string,
  otherUserId: string,
  query: { cursor?: string | undefined; limit: number },
): Promise<{ items: ChatMessageV2Dto[]; nextCursor: string | null }> {
  const [other] = await deps.db
    .select({ id: users.id, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, otherUserId))
    .limit(1);
  if (!other || other.deletedAt) throw notFound("Không tìm thấy người dùng.");

  if (otherUserId === actorId) return { items: [], nextCursor: null };

  const after = query.cursor
    ? await decodeCursor(deps.config.cursorSecret, "dm_messages", query.cursor)
    : null;
  const [low, high] = actorId < otherUserId ? [actorId, otherUserId] : [otherUserId, actorId];

  const rows = await deps.db
    .select({
      row: chatMessages,
      createdAtRaw: sql<string>`${chatMessages.createdAt}::text`,
    })
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.channel, "dm"),
        eq(chatMessages.dmUserLow, low),
        eq(chatMessages.dmUserHigh, high),
        isNull(chatMessages.deletedAt),
        after
          ? sql`(${chatMessages.createdAt}, ${chatMessages.id}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
    .limit(query.limit + 1);

  const pageRows = rows.slice(0, query.limit);
  const senders = await loadSenders(
    deps,
    pageRows.map((r) => r.row.authorId),
  );
  const attachments = await loadChatAttachments(
    deps,
    actorId,
    pageRows.map((r) => r.row.id),
  );
  const items = pageRows.map(({ row }) => toChatMessageDto(row, senders, attachments.get(row.id)));
  const last = pageRows.at(-1);
  const nextCursor =
    rows.length > query.limit && last
      ? await encodeCursor(deps.config.cursorSecret, "dm_messages", {
          sortKey: last.createdAtRaw,
          id: last.row.id,
        })
      : null;

  return { items, nextCursor };
}

export async function deleteChatMessage(
  deps: { db: DbOrTx } & Pick<Deps, "clock" | "ids" | "eventBus">,
  actorId: string,
  chatMessageId: string,
): Promise<void> {
  const [row] = await deps.db
    .select()
    .from(chatMessages)
    .where(and(eq(chatMessages.id, chatMessageId), isNull(chatMessages.deletedAt)))
    .limit(1);
  if (!row) throw notFound("Không tìm thấy tin nhắn.");

  if (row.channel === "dm") {
    if (actorId !== row.dmUserLow && actorId !== row.dmUserHigh) {
      throw notFound("Không tìm thấy tin nhắn.");
    }
    if (row.authorId !== actorId) {
      throw forbidden("Bạn không có quyền xoá tin nhắn này.");
    }
  } else {
    if (!row.spaceId) throw notFound("Không tìm thấy tin nhắn.");
    const { role } = await requireMember(deps, row.spaceId, actorId);
    if (row.authorId !== actorId && !can(role, "chat.delete_others")) {
      throw forbidden("Bạn không có quyền xoá tin nhắn này.");
    }
  }

  const now = deps.clock.now();
  const [removed] = await deps.db
    .update(chatMessages)
    .set({ deletedAt: now })
    .where(and(eq(chatMessages.id, chatMessageId), isNull(chatMessages.deletedAt)))
    .returning({ id: chatMessages.id });
  if (!removed) return;
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    type: "chat.removed",
    v: BUS_EVENT_VERSION,
    t: now.getTime(),
    spaceId: row.channel === "dm" ? null : row.spaceId,
    data: {
      chatMessageId: row.id,
      channel: row.channel,
      zoneId: row.channel === "zone" ? row.zoneId : null,
      dmUserIds:
        row.channel === "dm" && row.dmUserLow && row.dmUserHigh ? [row.dmUserLow, row.dmUserHigh] : null,
    },
  });
}
