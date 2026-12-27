import type { NotificationView } from "./notification-view.ts";

export const NOTIFICATION_FILTERS = [
  { value: "all", label: "Tất cả" },
  { value: "mentions", label: "Nhắc đến" },
  { value: "events", label: "Sự kiện" },
  { value: "spaces", label: "Xóm" },
] as const;

export type NotificationFilter = (typeof NOTIFICATION_FILTERS)[number]["value"];

const categories: Record<NotificationView["kind"], NotificationFilter> = {
  mention: "mentions",
  comment_replied: "mentions",
  meetup_invited: "events",
  meetup_starting: "events",
  meetup_commented: "events",
  recap_ready: "events",
  space_invited: "spaces",
  member_joined: "spaces",
  area_unlocked: "spaces",
  vote_opened: "spaces",
  vote_closed: "spaces",
  knock: "spaces",
  reward_granted: "spaces",
  quest_completed: "spaces",
  streak_at_risk: "spaces",
  focus_check: "spaces",
  report_resolved: "spaces",
  weekly_digest: "spaces",
  "join.requested": "spaces",
  "join.resolved": "spaces",
  followed: "all",
  post_commented: "all",
  post_reacted: "all",
  thanks_received: "all",
  chat_dm: "all",
};

export function filterNotifications(items: readonly NotificationView[], filter: NotificationFilter) {
  if (filter === "all") return items;
  return items.filter((item) => categories[item.kind] === filter);
}
