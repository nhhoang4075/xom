import { schema } from "@xom/db";
import { and, count, eq, isNull } from "drizzle-orm";
import { knownNotificationKind } from "#src/notifications/notification-kind.ts";
import type { Deps } from "#src/shared/deps.ts";

const { notifications } = schema;

export async function countUnreadNotifications(deps: Pick<Deps, "db">, userId: string): Promise<number> {
  const [row] = await deps.db
    .select({ unreadCount: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), knownNotificationKind(), isNull(notifications.readAt)));
  return row?.unreadCount ?? 0;
}
