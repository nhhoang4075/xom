import { schema } from "@xom/db";
import { BUS_EVENT_VERSION, type BusEvent } from "@xom/protocol/bus";
import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";
import { getMemberSettings } from "#src/spaces/spaces.ts";
import { getUserSettings } from "#src/users/settings.ts";
import { currentMembers } from "#src/world/members.ts";

const { notifications } = schema;

type FollowCreatedBusEvent = Extract<BusEvent, { type: "follow.created" }>;
type ThanksSentBusEvent = Extract<BusEvent, { type: "thanks.sent" }>;
type SocialNotificationKind = "followed" | "thanks_received";

async function createNotification(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  input: {
    userId: string;
    kind: SocialNotificationKind;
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

  await deps.eventBus.publish({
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
  });
}

async function getUserSettingsOrNull(deps: Pick<Deps, "db">, userId: string) {
  try {
    return await getUserSettings(deps, userId);
  } catch (error) {
    if (error instanceof AppError && error.code === "not_found") return null;
    throw error;
  }
}

export async function notifyFollowed(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  event: FollowCreatedBusEvent,
): Promise<void> {
  const { followerId, targetId, targetKind } = event.data;
  if (targetKind !== "user" || followerId === targetId) return;

  const userSettings = await getUserSettingsOrNull(deps, targetId);
  if (!userSettings) return;
  const { in_app: inAppEnabled, push: pushEnabled } = userSettings.notifications.followed;
  if (!inAppEnabled && !pushEnabled) return;

  const data = { followerId, actorId: followerId };
  const dedupeKey = `followed:${followerId}:${targetId}`;
  if (!inAppEnabled) {
    await deps.eventBus.publish({
      busEventId: deps.ids.uuid(),
      type: "notification.push_requested",
      v: BUS_EVENT_VERSION,
      t: deps.clock.now().getTime(),
      spaceId: null,
      data: { pushDeliveryId: dedupeKey, userId: targetId, kind: "followed", data },
    });
    return;
  }

  await createNotification(deps, { userId: targetId, kind: "followed", spaceId: null, data, dedupeKey });
}

export async function notifyThanksReceived(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  event: ThanksSentBusEvent,
): Promise<void> {
  const { fromUserId, thanksId, toUserId } = event.data;
  if (fromUserId === toUserId) return;

  if (event.spaceId) {
    const members = await currentMembers({ db: deps.db }, event.spaceId, [toUserId]);
    if (!members.has(toUserId)) return;

    try {
      const memberSettings = await getMemberSettings({ db: deps.db }, event.spaceId, toUserId);
      if (memberSettings.muteSpace) return;
    } catch (error) {
      if (error instanceof AppError && error.code === "not_found") return;
      throw error;
    }
  }

  const userSettings = await getUserSettingsOrNull(deps, toUserId);
  if (!userSettings?.notifications.thanks_received.in_app) return;

  await createNotification(deps, {
    userId: toUserId,
    kind: "thanks_received",
    spaceId: event.spaceId,
    data: { thanksId, actorId: fromUserId },
    dedupeKey: `thanks_received:${thanksId}:${toUserId}`,
  });
}
