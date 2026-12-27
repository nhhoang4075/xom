import { schema } from "@xom/db";
import { BUS_EVENT_VERSION, type BusEvent } from "@xom/protocol/bus";
import { and, eq, isNull } from "drizzle-orm";
import { writeNotification } from "#src/notifications/write-notification.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";
import { getMemberSettings } from "#src/spaces/spaces.ts";
import { getUserSettings } from "#src/users/settings.ts";
import { currentMembers } from "#src/world/members.ts";

const { spaceMembers, zoneVisits } = schema;

type ChatSentBusEvent = Extract<BusEvent, { type: "chat.sent" }>;

export async function notifyChatMentions(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  event: ChatSentBusEvent,
): Promise<void> {
  const { channel, chatMessageId, mentionAll, mentions, senderId, zoneId } = event.data;
  const spaceId = event.spaceId;
  if (channel === "dm") return notifyDirectMessage(deps, event);
  if (!mentionAll && mentions.length === 0) return;
  if (!spaceId) throw new Error("chat.sent requires spaceId for mention notifications");
  if (channel === "zone" && !zoneId)
    throw new Error("chat.sent requires zoneId for zone mention notifications");

  const recipientIds = new Set(mentions);
  if (mentionAll) {
    const audience =
      channel === "space"
        ? await deps.db
            .select({ userId: spaceMembers.userId })
            .from(spaceMembers)
            .where(eq(spaceMembers.spaceId, spaceId))
        : await deps.db
            .select({ userId: zoneVisits.userId })
            .from(zoneVisits)
            .where(
              and(
                eq(zoneVisits.spaceId, spaceId),
                eq(zoneVisits.zoneId, zoneId as string),
                isNull(zoneVisits.leftAt),
              ),
            );
    for (const member of audience) recipientIds.add(member.userId);
  }
  recipientIds.delete(senderId);
  if (recipientIds.size === 0) return;

  const members = await currentMembers({ db: deps.db }, spaceId, [...recipientIds]);
  const recipients = await Promise.all(
    [...members.keys()].map(async (userId) => {
      try {
        const [userSettings, memberSettings] = await Promise.all([
          getUserSettings({ db: deps.db }, userId),
          getMemberSettings({ db: deps.db }, spaceId, userId),
        ]);
        return { userId, userSettings, memberSettings };
      } catch (error) {
        if (error instanceof AppError && error.code === "not_found") return null;
        throw error;
      }
    }),
  );

  const payload = {
    chatMessageId,
    channel,
    spaceId,
    zoneId,
    senderId,
    mentionAll,
  };
  for (const recipient of recipients) {
    if (!recipient) continue;
    if (recipient.memberSettings.muteSpace || recipient.memberSettings.muteSpaceChat) continue;
    const inAppEnabled = recipient.userSettings.notifications.mention.in_app;
    const pushEnabled = recipient.userSettings.notifications.mention.push;
    if (!inAppEnabled && !pushEnabled) continue;

    if (!inAppEnabled) {
      await deps.eventBus.publish({
        busEventId: deps.ids.uuid(),
        type: "notification.push_requested",
        v: BUS_EVENT_VERSION,
        t: deps.clock.now().getTime(),
        spaceId,
        data: {
          pushDeliveryId: `mention:${chatMessageId}:${recipient.userId}`,
          userId: recipient.userId,
          kind: "mention",
          data: payload,
        },
      });
      continue;
    }

    await writeNotification(deps, {
      userId: recipient.userId,
      kind: "mention",
      spaceId,
      data: payload,
      dedupeKey: `mention:${chatMessageId}:${recipient.userId}`,
    });
  }
}

async function notifyDirectMessage(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  event: ChatSentBusEvent,
): Promise<void> {
  const { chatMessageId, senderId, toUserId } = event.data;
  const spaceId = event.spaceId;
  if (!toUserId || toUserId === senderId) return;

  let settings: Awaited<ReturnType<typeof getUserSettings>>;
  try {
    settings = await getUserSettings({ db: deps.db }, toUserId);
  } catch (error) {
    if (error instanceof AppError && error.code === "not_found") return;
    throw error;
  }
  const { in_app: inApp, push } = settings.notifications.chat_dm;
  if (!inApp && !push) return;

  const data = { actorId: senderId, senderId, chatMessageId };
  const dedupeKey = `chat_dm:${chatMessageId}:${toUserId}`;
  if (!inApp) {
    await deps.eventBus.publish({
      busEventId: deps.ids.uuid(),
      type: "notification.push_requested",
      v: BUS_EVENT_VERSION,
      t: deps.clock.now().getTime(),
      spaceId,
      data: { pushDeliveryId: dedupeKey, userId: toUserId, kind: "chat_dm", data },
    });
    return;
  }
  await writeNotification(deps, { userId: toUserId, kind: "chat_dm", spaceId, data, dedupeKey });
}
