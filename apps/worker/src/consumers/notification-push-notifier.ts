import type { Logger } from "@xom/core/ports/logger";
import type { Notifier, NotifierPayload, NotifierSubscription } from "@xom/core/ports/notifier";
import type { PresenceRecord } from "@xom/core/ports/presence-store";
import { minutesUntilStart } from "@xom/core/rules";
import { listMemberSpaceIds } from "@xom/db";
import type { MemberSettings, NOTIFICATION_KINDS, UserSettings } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import {
  AppError,
  areFriends as areUsersFriends,
  deleteExpiredPushSubscription,
  getMemberSettings,
  getUserById,
  getUserSettings,
  isSafePushEndpoint,
  listPushSubscriptions,
} from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";

type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
type NotificationCreatedEvent = Extract<BusEvent, { type: "notification.created" }>;
type NotificationPushRequestedEvent = Extract<BusEvent, { type: "notification.push_requested" }>;
type PushEvent = NotificationCreatedEvent | NotificationPushRequestedEvent;
type ExpiredSubscriptionDelete = (subscriptionId: string) => Promise<void>;

const actorIdFields = [
  "actorId",
  "senderId",
  "requesterId",
  "fromUserId",
  "inviterId",
  "commenterId",
  "reactorId",
];

export const notificationPushNotifier = defineConsumer({
  name: "notification-push-notifier",
  types: ["notification.created", "notification.push_requested"],
  handle: async (event, deps) => {
    const { userId, kind, data } = pushEventData(event);
    const actorIds = notificationActorIds(data);
    if (actorIds.includes(userId)) return;

    let settings: UserSettings;
    try {
      settings = await getUserSettings({ db: deps.db }, userId);
    } catch (error) {
      if (error instanceof AppError && error.code === "not_found") return;
      throw error;
    }

    if (!shouldSendPushNotification(userId, kind, data, settings)) return;
    const spaceId = event.spaceId ?? stringData(data, "spaceId");
    if (spaceId) {
      let isMuted = false;
      try {
        const memberSettings = await getMemberSettings({ db: deps.db }, spaceId, userId);
        isMuted = !shouldSendPushForMemberSettings(kind, memberSettings, data);
      } catch (error) {
        if (!(error instanceof AppError && error.code === "not_found")) throw error;
      }
      if (isMuted) return;
    }

    let presence: PresenceRecord | null = null;
    try {
      const spaceIds = spaceId ? [spaceId] : await listMemberSpaceIds(deps.db, userId);
      const records = await Promise.all(spaceIds.map((id) => deps.presenceStore.get(id, userId)));
      presence = records.find((record) => record?.state === "busy") ?? records[0] ?? null;
    } catch (error) {
      deps.logger.warn("presence lookup failed; push suppressed", { spaceId, userId, err: error });
      return;
    }
    let isFriend = false;
    if (presence?.state === "busy" && kind === "chat_dm") {
      const senderId = stringData(data, "senderId") ?? actorIds[0];
      if (!senderId) return;
      try {
        isFriend = await areUsersFriends({ db: deps.db }, userId, senderId);
      } catch (error) {
        deps.logger.warn("friend lookup failed; push suppressed", { userId, senderId, err: error });
        return;
      }
    }
    if (!shouldSendPushForPresence(kind, presence, isFriend)) return;

    const rows = await listPushSubscriptions({ db: deps.db }, userId);
    if (rows.length === 0) return;

    const actor = actorIds[0] ? await getUserById({ db: deps.db }, actorIds[0]) : null;
    const payload = notificationPushPayload(
      event,
      actor && actor.deletedAt === null ? actor.displayName : undefined,
    );
    if (!payload) return;
    const subscriptions = rows.map((row) => ({
      id: row.id,
      endpoint: row.endpoint,
      keys: { p256dh: row.p256dh, auth: row.auth },
    }));
    await sendPushToSubscriptions(
      deps.notifier,
      deps.logger,
      subscriptions,
      payload,
      async (subscriptionId) => deleteExpiredPushSubscription({ db: deps.db }, subscriptionId),
    );
  },
});

export function notificationActorIds(data: Record<string, unknown>): string[] {
  return actorIdFields.flatMap((field) => {
    const value = data[field];
    return typeof value === "string" && value.length > 0 ? [value] : [];
  });
}

export function shouldSendPushNotification(
  userId: string,
  kind: NotificationKind,
  data: Record<string, unknown>,
  settings: UserSettings,
): boolean {
  if (notificationActorIds(data).includes(userId)) return false;
  if (!settings.notifications[kind].push) return false;
  if (kind === "focus_check" && !settings.focus.checkViaPush) return false;
  return true;
}

export function shouldSendPushForMemberSettings(
  kind: NotificationKind,
  memberSettings: Pick<MemberSettings, "muteSpace" | "muteSpaceChat">,
  data: Record<string, unknown> = {},
): boolean {
  return (
    (kind === "knock" ||
      !memberSettings.muteSpace ||
      (kind === "meetup_starting" && data.answer === "yes")) &&
    !(kind === "mention" && memberSettings.muteSpaceChat)
  );
}

export function shouldSendPushForPresence(
  kind: NotificationKind,
  presence: Pick<PresenceRecord, "state"> | null,
  isFriend: boolean,
): boolean {
  if (presence?.state !== "busy") return true;
  if (kind === "meetup_starting") return true;
  if (kind === "chat_dm") return isFriend;
  return false;
}

export function notificationPushPayload(event: PushEvent, actorDisplayName?: string): NotifierPayload | null {
  const { pushDeliveryId, kind, data } = pushEventData(event);
  if (kind === "focus_check" && (!stringData(data, "focusSessionId") || !stringData(data, "checkId")))
    return null;
  const body = notificationText(kind, data, event.t, actorDisplayName);
  const spaceId = stringData(data, "spaceId") ?? event.spaceId;
  const spacePath = spaceId ? `/s/${encodeURIComponent(spaceId)}` : null;
  const chatMessageId = stringData(data, "chatMessageId");
  const zoneId = stringData(data, "zoneId");
  const meetupId = stringData(data, "meetupId");
  const startsAt = data.startsAt;
  const sourceKind = stringData(data, "sourceKind");
  const sourceId = stringData(data, "sourceId");
  const url =
    spacePath === null
      ? "/notifications"
      : kind === "recap_ready" && sourceKind && sourceId
        ? `/home?recap=${encodeURIComponent(`${sourceKind}:${sourceId}`)}`
        : kind === "mention" && chatMessageId
          ? `${spacePath}?chatMessageId=${encodeURIComponent(chatMessageId)}`
          : kind === "meetup_starting" && zoneId && meetupId && typeof startsAt === "number"
            ? `${spacePath}?goToMeetup=${encodeURIComponent(meetupId)}&startsAt=${startsAt}`
            : kind === "join.requested"
              ? `${spacePath}/admin?tab=join-requests`
              : spacePath;

  return { title: "Xóm", body, url, pushDeliveryId, kind, data };
}

export async function sendPushToSubscriptions(
  notifier: Notifier,
  logger: Logger,
  subscriptions: readonly (NotifierSubscription & { id: string })[],
  payload: NotifierPayload,
  deleteExpired: ExpiredSubscriptionDelete,
): Promise<void> {
  for (const subscription of subscriptions) {
    const { id, ...pushSubscription } = subscription;
    if (!isSafePushEndpoint(pushSubscription.endpoint)) {
      logger.warn("Web Push endpoint rejected", { subscriptionId: id });
      continue;
    }
    try {
      const response = await notifier.send(pushSubscription, payload);
      if (response.statusCode === 404 || response.statusCode === 410) {
        await cleanExpiredSubscription(logger, id, response.statusCode, deleteExpired);
      } else if (response.statusCode < 200 || response.statusCode >= 300) {
        logger.warn("Web Push send returned an unsuccessful status", {
          subscriptionId: id,
          statusCode: response.statusCode,
        });
      }
    } catch (error) {
      const statusCode = statusCodeOf(error);
      if (statusCode === 404 || statusCode === 410) {
        await cleanExpiredSubscription(logger, id, statusCode, deleteExpired);
      } else {
        logger.warn("Web Push send failed", { subscriptionId: id, err: error });
      }
    }
  }
}

function notificationText(
  kind: NotificationKind,
  data: Record<string, unknown>,
  sentAt: number,
  actorDisplayName?: string,
): string {
  const actor = actorDisplayName ?? "Ai đó";
  const channel = data.channel === "space" ? "cả xóm" : data.channel === "zone" ? "phòng" : "chat";

  switch (kind) {
    case "followed":
      return `${actor} đã theo dõi bạn`;
    case "post_commented":
      return `${actor} đã bình luận về bài đăng của bạn`;
    case "post_reacted":
      return `${actor} đã thả cảm xúc vào bài đăng của bạn`;
    case "comment_replied":
      return `${actor} đã trả lời bình luận của bạn`;
    case "thanks_received":
      return `${actor} đã gửi lời cảm ơn`;
    case "reward_granted":
      return typeof data.coins === "number" ? `Bạn nhận được ${data.coins} Xu` : "Bạn vừa nhận được thưởng";
    case "quest_completed":
      return "Bạn đã hoàn thành nhiệm vụ";
    case "area_unlocked":
      return "Xóm vừa mở một khu mới";
    case "vote_opened":
      return "Một cuộc bình chọn mới đã mở";
    case "vote_closed":
      return "Cuộc bình chọn đã kết thúc";
    case "meetup_invited":
      return `${actor} đã mời bạn tham gia sự kiện`;
    case "meetup_starting":
      return meetupStartingText(data, sentAt);
    case "meetup_commented":
      return `${actor} đã bình luận về sự kiện`;
    case "space_invited":
      return `${actor} đã mời bạn vào xóm`;
    case "member_joined":
      return `${actor} đã tham gia xóm`;
    case "recap_ready": {
      const title = stringData(data, "title");
      return title ? `Bản tóm tắt “${title}” đã sẵn sàng` : "Bản tóm tắt đã sẵn sàng";
    }
    case "streak_at_risk":
      return "Chuỗi ngày của bạn sắp mất";
    case "focus_check":
      return "Đã đến lúc xác nhận phiên tập trung";
    case "chat_dm":
      return `${actor} đã nhắn tin cho bạn`;
    case "report_resolved":
      return "Báo cáo của bạn đã được xử lý";
    case "knock":
      return `${actor} xin vào phòng`;
    case "mention":
      return `Bạn được nhắc tên trong chat ${channel}`;
    case "weekly_digest":
      return "Bản tóm tắt tuần đã sẵn sàng";
    case "join.requested":
      return `${actor} xin vào xóm`;
    case "join.resolved":
      return data.state === "approved"
        ? "Yêu cầu vào xóm của bạn đã được chấp nhận"
        : "Yêu cầu vào xóm của bạn không được chấp nhận";
  }
}

function meetupStartingText(data: Record<string, unknown>, sentAt: number): string {
  const title = stringData(data, "title");
  if (!title || typeof data.startsAt !== "number") return "Sự kiện sắp bắt đầu";
  const text = `${title} bắt đầu sau ${minutesUntilStart(data.startsAt, sentAt)} phút`;
  const zoneName = stringData(data, "zoneName");
  return zoneName ? `${text} · ${zoneName}` : text;
}

function stringData(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function statusCodeOf(error: unknown): number | null {
  if (typeof error !== "object" || error === null || !("statusCode" in error)) return null;
  return typeof error.statusCode === "number" ? error.statusCode : null;
}

function pushEventData(event: PushEvent): {
  pushDeliveryId: string;
  userId: string;
  kind: NotificationKind;
  data: Record<string, unknown>;
} {
  if (event.type === "notification.created") {
    return {
      pushDeliveryId: event.data.notificationId,
      userId: event.data.userId,
      kind: event.data.kind,
      data: event.data.data,
    };
  }
  return {
    pushDeliveryId: event.data.pushDeliveryId,
    userId: event.data.userId,
    kind: event.data.kind,
    data: event.data.data,
  };
}

async function cleanExpiredSubscription(
  logger: Logger,
  subscriptionId: string,
  statusCode: number,
  deleteExpired: ExpiredSubscriptionDelete,
): Promise<void> {
  logger.warn("Web Push subscription returned an expired endpoint status", { subscriptionId, statusCode });
  try {
    await deleteExpired(subscriptionId);
  } catch (error) {
    logger.warn("Failed to delete expired Web Push subscription", { subscriptionId, err: error });
  }
}
