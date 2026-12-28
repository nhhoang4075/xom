import type { LucideIcon } from "lucide-react";
import {
  AtSign,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  DoorOpen,
  FileText,
  Flame,
  Heart,
  House,
  Map as MapIcon,
  MessageCircle,
  MessageSquareText,
  PartyPopper,
  ShieldCheck,
  Trophy,
  UserPlus,
  Vote,
  Zap,
} from "lucide-react";
import { meetupStartingText } from "#src/lib/calendar/meetup-starting.ts";
import { goToHref } from "#src/lib/go-to-route.ts";
import type { NotificationView } from "#src/lib/notifications/notification-view.ts";
import { recapHref, recapSourceFrom } from "#src/lib/recap.ts";
import { relativeTime } from "#src/lib/relative-date.ts";

type NotificationKind = NotificationView["kind"];

type NotificationMeta = {
  icon: LucideIcon;
  text: (notification: NotificationView) => string;
};

const actorText = (notification: NotificationView) => notification.actor?.displayName ?? "Ai đó";
const channelName = (notification: NotificationView) =>
  notification.data.channel === "space" ? "cả xóm" : notification.data.channel === "zone" ? "phòng" : "chat";

const NOTIFICATION_META: Record<NotificationKind, NotificationMeta> = {
  followed: { icon: UserPlus, text: (item) => `${actorText(item)} đã theo dõi bạn` },
  post_commented: {
    icon: MessageCircle,
    text: (item) => `${actorText(item)} đã bình luận về bài đăng của bạn`,
  },
  post_reacted: { icon: Heart, text: (item) => `${actorText(item)} đã thả cảm xúc vào bài đăng của bạn` },
  comment_replied: {
    icon: MessageSquareText,
    text: (item) => `${actorText(item)} đã trả lời bình luận của bạn`,
  },
  thanks_received: { icon: Heart, text: (item) => `${actorText(item)} đã gửi lời cảm ơn` },
  reward_granted: {
    icon: CircleDollarSign,
    text: (item) =>
      typeof item.data.coins === "number"
        ? `Bạn nhận được ${item.data.coins} Xu`
        : "Bạn vừa nhận được thưởng",
  },
  quest_completed: { icon: Trophy, text: () => "Bạn đã hoàn thành nhiệm vụ" },
  area_unlocked: { icon: MapIcon, text: () => "Xóm vừa mở một khu mới" },
  vote_opened: { icon: Vote, text: () => "Một cuộc bình chọn mới đã mở" },
  vote_closed: { icon: CheckCircle2, text: () => "Cuộc bình chọn đã kết thúc" },
  meetup_invited: { icon: CalendarDays, text: (item) => `${actorText(item)} đã mời bạn tham gia sự kiện` },
  meetup_starting: {
    icon: CalendarClock,
    text: (item) => {
      const title = dataId(item, "title");
      return title && typeof item.data.startsAt === "number"
        ? meetupStartingText({ title, startsAt: item.data.startsAt }, dataId(item, "zoneName"), item.t)
        : "Sự kiện sắp bắt đầu";
    },
  },
  meetup_commented: { icon: MessageCircle, text: (item) => `${actorText(item)} đã bình luận về sự kiện` },
  space_invited: { icon: House, text: (item) => `${actorText(item)} đã mời bạn vào xóm` },
  member_joined: { icon: UserPlus, text: (item) => `${actorText(item)} đã tham gia xóm` },
  recap_ready: {
    icon: FileText,
    text: (item) => {
      const title = dataId(item, "title");
      return title ? `Bản tóm tắt “${title}” đã sẵn sàng` : "Bản tóm tắt đã sẵn sàng";
    },
  },
  streak_at_risk: { icon: Flame, text: () => "Chuỗi ngày của bạn sắp mất" },
  focus_check: { icon: Zap, text: () => "Đã đến lúc xác nhận phiên tập trung" },
  chat_dm: { icon: MessageCircle, text: (item) => `${actorText(item)} đã nhắn tin cho bạn` },
  report_resolved: { icon: ShieldCheck, text: () => "Báo cáo của bạn đã được xử lý" },
  knock: { icon: DoorOpen, text: (item) => `${actorText(item)} xin vào phòng` },
  mention: { icon: AtSign, text: (item) => `Bạn được nhắc tên trong chat ${channelName(item)}` },
  weekly_digest: { icon: PartyPopper, text: () => "Bản tóm tắt tuần đã sẵn sàng" },
  "join.requested": { icon: UserPlus, text: (item) => `${actorText(item)} xin vào xóm` },
  "join.resolved": {
    icon: House,
    text: (item) =>
      item.data.state === "approved"
        ? "Yêu cầu vào xóm của bạn đã được chấp nhận"
        : "Yêu cầu vào xóm của bạn không được chấp nhận",
  },
};

function dataId(notification: { data: Record<string, unknown> }, key: string): string | null {
  const value = notification.data[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function notificationIcon(kind: NotificationKind): LucideIcon {
  return NOTIFICATION_META[kind].icon;
}

export function notificationText(notification: NotificationView): string {
  return NOTIFICATION_META[notification.kind].text(notification);
}

export function notificationGoTo(notification: NotificationView, now = Date.now()): string | null {
  if (notification.kind !== "meetup_starting") return null;
  const spaceId = dataId(notification, "spaceId") ?? notification.spaceId;
  const zoneId = dataId(notification, "zoneId");
  const meetupId = dataId(notification, "meetupId");
  const { startsAt, endsAt } = notification.data;
  return spaceId &&
    zoneId &&
    meetupId &&
    typeof startsAt === "number" &&
    typeof endsAt === "number" &&
    now < endsAt
    ? goToHref(spaceId, meetupId, startsAt)
    : null;
}

export function notificationTarget(notification: NotificationView): string | null {
  if (notification.kind === "followed")
    return notification.actor ? `/u/${encodeURIComponent(notification.actor.handle)}` : null;
  if (notification.kind === "post_commented" || notification.kind === "post_reacted") return "/home";
  if (notification.kind === "recap_ready") {
    const source = recapSourceFrom(notification.data.sourceKind, notification.data.sourceId);
    return source ? recapHref(source) : "/home";
  }
  const spaceId = dataId(notification, "spaceId") ?? notification.spaceId ?? null;
  if (notification.kind === "chat_dm") {
    const senderId = dataId(notification, "senderId");
    if (spaceId && senderId) return `/s/${encodeURIComponent(spaceId)}?dm=${encodeURIComponent(senderId)}`;
    return notification.actor ? `/u/${encodeURIComponent(notification.actor.handle)}` : null;
  }
  if (!spaceId) return null;
  const goTo = notificationGoTo(notification);
  if (goTo) return goTo;
  const spacePath = `/s/${encodeURIComponent(spaceId)}`;
  if (notification.kind === "join.requested") return `${spacePath}/admin?tab=join-requests`;
  const meetupId = dataId(notification, "meetupId");
  if (meetupId && (notification.kind === "meetup_invited" || notification.kind === "meetup_commented"))
    return `${spacePath}/meetups/${encodeURIComponent(meetupId)}`;
  if (notification.kind !== "mention") return spacePath;
  const chatMessageId = dataId(notification, "chatMessageId");
  return chatMessageId ? `${spacePath}?chatMessageId=${encodeURIComponent(chatMessageId)}` : spacePath;
}

export function formatNotificationTime(timestamp: number, now = Date.now()): string {
  const elapsedSeconds = Math.round((timestamp - now) / 1000);
  if (Math.abs(elapsedSeconds) < 60) return "Dưới 1 phút trước";
  const elapsedMinutes = Math.round(elapsedSeconds / 60);
  if (Math.abs(elapsedMinutes) < 60) return relativeTime.format(elapsedMinutes, "minute");
  const elapsedHours = Math.round(elapsedMinutes / 60);
  if (Math.abs(elapsedHours) < 24) return relativeTime.format(elapsedHours, "hour");
  return relativeTime.format(Math.round(elapsedHours / 24), "day");
}
