import type { UserTopic } from "@xom/core/ports/user-topic";
import type { Db } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { countUnreadNotifications } from "@xom/services";

export const WORLD_NOTIFICATION_GROUP = "world";

export function createNotificationSync({ db, userTopic }: { db: Db; userTopic: UserTopic }) {
  return async (event: BusEvent): Promise<void> => {
    if (event.type !== "notification.created") return;
    const unreadCount = await countUnreadNotifications({ db }, event.data.userId);
    await userTopic.publish(event.data.userId, {
      type: "notification:created",
      notification: {
        notificationId: event.data.notificationId,
        kind: event.data.kind,
        data: event.data.data,
        t: event.t,
      },
      unreadCount,
    });
  };
}
