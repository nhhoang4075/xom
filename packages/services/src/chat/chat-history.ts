import { can, canEnterPrivateZone } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { ChatMessageDto, DmThread } from "@xom/protocol";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, forbidden, notFound } from "#src/shared/errors.ts";
import { requireMember } from "#src/spaces/spaces.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { chatMessageImages, chatMessages, users, zones, zoneAccess } = schema;
type ChatRow = typeof chatMessages.$inferSelect;

async function loadSenders(deps: Pick<Deps, "db">, userIds: string[]) {
  const unique = [...new Set(userIds)];
  if (!unique.length) return new Map<string, ReturnType<typeof toUserSummary>>();
  const rows = await deps.db.select().from(users).where(inArray(users.id, unique));
  return new Map(rows.map((u) => [u.id, toUserSummary(u)]));
}

function toChatMessageDto(
  row: ChatRow,
  senders: Map<string, ReturnType<typeof toUserSummary>>,
): ChatMessageDto {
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
    fileId: row.fileId,
    ...(row.chatImageId ? { chatImageId: row.chatImageId } : {}),
    createdAt: row.createdAt.toISOString(),
  };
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
): Promise<{ items: ChatMessageDto[]; nextCursor: string | null }> {
  const { role } = await requireMember(deps, spaceId, actorId);

  if (query.channel === "zone") {
    if (!query.zoneId) {
      throw new AppError("validation_failed", "Cần chọn phòng khi xem lịch sử chat phòng.");
    }
    const [zone] = await deps.db
      .select({ id: zones.id, privacy: zones.privacy })
      .from(zones)
      .where(and(eq(zones.id, query.zoneId), eq(zones.spaceId, spaceId)))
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

  const after = query.cursor
    ? await decodeCursor(deps.config.cursorSecret, "space_chat", query.cursor)
    : null;

  const rows = await deps.db
    .select({
      row: chatMessages,
      createdAtRaw: sql<string>`${chatMessages.createdAt}::text`,
    })
    .from(chatMessages)
    .leftJoin(chatMessageImages, eq(chatMessageImages.chatMessageId, chatMessages.id))
    .where(
      and(
        eq(chatMessages.channel, query.channel),
        eq(chatMessages.spaceId, spaceId),
        query.channel === "zone" && query.zoneId
          ? eq(chatMessages.zoneId, query.zoneId)
          : isNull(chatMessages.zoneId),
        isNull(chatMessages.deletedAt),
        or(isNull(chatMessages.chatImageId), sql`${actorId}::uuid = ANY(${chatMessageImages.recipientIds})`),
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
  const items = pageRows.map(({ row }) => toChatMessageDto(row, senders));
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
): Promise<{ items: DmThread[]; nextCursor: string | null }> {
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
        fileId: chatMessages.fileId,
        chatImageId: chatMessages.chatImageId,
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

  const items: DmThread[] = pageRows.map((r) => {
    const otherId = r.dmUserLow === actorId ? r.dmUserHigh : r.dmUserLow;
    const withUser = otherId ? userMap.get(otherId) : undefined;
    if (!withUser) throw notFound("Không tìm thấy người dùng.");
    return {
      withUser,
      lastMessage: toChatMessageDto(r, userMap),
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
): Promise<{ items: ChatMessageDto[]; nextCursor: string | null }> {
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
  const items = pageRows.map(({ row }) => toChatMessageDto(row, senders));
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
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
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
