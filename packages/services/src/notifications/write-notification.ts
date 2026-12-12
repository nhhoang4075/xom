import { schema } from "@xom/db";
import type { Notification } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import type { Deps } from "#src/shared/deps.ts";

const { notifications } = schema;

type WriteNotificationDeps = Pick<Deps, "db" | "clock" | "ids" | "eventBus">;

export async function writeNotification(
  deps: WriteNotificationDeps,
  input: {
    userId: string;
    kind: Notification["kind"];
    spaceId: string | null;
    data: Record<string, unknown>;
    dedupeKey: string;
  },
): Promise<void> {
  const [notification] = await deps.db
    .insert(notifications)
    .values({
      userId: input.userId,
      kind: input.kind,
      spaceId: input.spaceId,
      payload: input.data,
      dedupeKey: input.dedupeKey,
    })
    .onConflictDoNothing({ target: notifications.dedupeKey })
    .returning({ notificationId: notifications.id });
  if (!notification) return;

  const event: BusEvent = {
    busEventId: deps.ids.uuid(),
    type: "notification.created",
    v: BUS_EVENT_VERSION,
    t: deps.clock.now().getTime(),
    spaceId: input.spaceId,
    data: {
      notificationId: notification.notificationId,
      userId: input.userId,
      kind: input.kind,
      data: input.data,
    },
  };
  await deps.eventBus.publish(event);
}
