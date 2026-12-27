import { schema } from "@xom/db";
import { BUS_EVENT_VERSION, type BusEvent } from "@xom/protocol/bus";
import { and, eq, inArray } from "drizzle-orm";
import { writeNotification } from "#src/notifications/write-notification.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";
import { getMemberSettings } from "#src/spaces/spaces.ts";
import { getUserSettings } from "#src/users/settings.ts";
import { currentMembers } from "#src/world/members.ts";

const { spaceMembers } = schema;

type JoinRequestedBusEvent = Extract<BusEvent, { type: "join.requested" }>;
type JoinResolvedBusEvent = Extract<BusEvent, { type: "join.resolved" }>;
type NotificationDeps = Pick<Deps, "db" | "clock" | "ids" | "eventBus">;

async function orNull<T>(value: Promise<T>): Promise<T | null> {
  try {
    return await value;
  } catch (error) {
    if (error instanceof AppError && error.code === "not_found") return null;
    throw error;
  }
}

async function notify(
  deps: NotificationDeps,
  input: {
    userId: string;
    kind: "join.requested" | "join.resolved";
    spaceId: string;
    data: Record<string, unknown>;
    dedupeKey: string;
  },
): Promise<void> {
  const { userId, kind, spaceId, data, dedupeKey } = input;
  const [userSettings, memberSettings] = await Promise.all([
    orNull(getUserSettings({ db: deps.db }, userId)),
    orNull(getMemberSettings({ db: deps.db }, spaceId, userId)),
  ]);
  if (!userSettings || memberSettings?.muteSpace) return;
  const channels = userSettings.notifications[kind];
  if (channels.in_app) {
    await writeNotification(deps, input);
    return;
  }
  if (!channels.push) return;
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    type: "notification.push_requested",
    v: BUS_EVENT_VERSION,
    t: deps.clock.now().getTime(),
    spaceId,
    data: { pushDeliveryId: dedupeKey, userId, kind, data },
  });
}

export async function notifyJoinRequested(
  deps: NotificationDeps,
  event: JoinRequestedBusEvent,
): Promise<void> {
  const { joinRequestId, userId } = event.data;
  const spaceId = event.spaceId;
  if (!spaceId) throw new Error("join.requested requires spaceId");
  const staff = await deps.db
    .select({ userId: spaceMembers.userId })
    .from(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, spaceId), inArray(spaceMembers.role, ["owner", "admin"])));
  const members = await currentMembers(
    { db: deps.db },
    spaceId,
    staff.map((member) => member.userId),
  );
  for (const recipientId of members.keys())
    await notify(deps, {
      userId: recipientId,
      kind: "join.requested",
      spaceId,
      data: { joinRequestId, actorId: userId, spaceId },
      dedupeKey: `join.requested:${joinRequestId}:pending:${recipientId}`,
    });
}

export async function notifyJoinResolved(deps: NotificationDeps, event: JoinResolvedBusEvent): Promise<void> {
  const { joinRequestId, userId, state } = event.data;
  const spaceId = event.spaceId;
  if (!spaceId) throw new Error("join.resolved requires spaceId");
  if (state === "cancelled") return;
  await notify(deps, {
    userId,
    kind: "join.resolved",
    spaceId,
    data: { joinRequestId, state, spaceId },
    dedupeKey: `join.resolved:${joinRequestId}:${state}:${userId}`,
  });
}
