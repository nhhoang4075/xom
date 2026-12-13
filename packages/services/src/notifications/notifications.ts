import { schema } from "@xom/db";
import type { MarkNotificationsReadRequest, Notification } from "@xom/protocol";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { knownNotificationKind } from "#src/notifications/notification-kind.ts";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { notifications, users } = schema;

function actorIdOf(payload: Record<string, unknown>): string | null {
  return typeof payload.actorId === "string" ? payload.actorId : null;
}

export async function listNotifications(
  deps: { db: Deps["db"]; config: Pick<Deps["config"], "cursorSecret"> },
  userId: string,
  query: { unreadOnly: boolean; cursor?: string | undefined; limit: number },
): Promise<{ items: Notification[]; nextCursor: string | null }> {
  const after = query.cursor
    ? await decodeCursor(deps.config.cursorSecret, "notifications", query.cursor)
    : null;

  const rows = await deps.db
    .select({
      row: notifications,
      createdAtRaw: sql<string>`${notifications.createdAt}::text`,
    })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        knownNotificationKind(),
        query.unreadOnly ? isNull(notifications.readAt) : undefined,
        after
          ? sql`(${notifications.createdAt}, ${notifications.id}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(query.limit + 1);

  const pageRows = rows.slice(0, query.limit);
  const actorIds = [
    ...new Set(pageRows.map((r) => actorIdOf(r.row.payload)).filter((id): id is string => id !== null)),
  ];

  const actorRows = actorIds.length
    ? await deps.db.select().from(users).where(inArray(users.id, actorIds))
    : [];
  const actors = new Map(actorRows.map((u) => [u.id, toUserSummary(u)]));

  const items: Notification[] = pageRows.map(({ row }) => {
    const actorId = actorIdOf(row.payload);
    return {
      notificationId: row.id,
      kind: row.kind as Notification["kind"],
      actor: actorId ? (actors.get(actorId) ?? null) : null,
      spaceId: row.spaceId,
      data: row.payload,
      readAt: row.readAt ? row.readAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  });

  const last = pageRows.at(-1);
  const nextCursor =
    rows.length > query.limit && last
      ? await encodeCursor(deps.config.cursorSecret, "notifications", {
          sortKey: last.createdAtRaw,
          id: last.row.id,
        })
      : null;

  return { items, nextCursor };
}

export async function markNotificationsRead(
  deps: Pick<Deps, "db" | "clock">,
  userId: string,
  input: z.output<typeof MarkNotificationsReadRequest>,
): Promise<void> {
  const now = deps.clock.now();
  if ("all" in input) {
    await deps.db
      .update(notifications)
      .set({ readAt: now })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
    return;
  }
  const ids = [...new Set(input.notificationIds)];
  if (!ids.length) return;
  await deps.db
    .update(notifications)
    .set({ readAt: now })
    .where(
      and(eq(notifications.userId, userId), inArray(notifications.id, ids), isNull(notifications.readAt)),
    );
}
