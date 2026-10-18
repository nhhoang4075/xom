/**
 * Vào zone, khoá phòng, xin vào. Nguồn: spec/02-domain.md §4.3.
 * Trạng thái khoá/xin vào do world giữ (hiện trong SpaceSim, trong bộ nhớ; sau này Redis khi có nhiều world); hàm ở đây chỉ quyết định.
 */
import type { KNOCK_OUTCOMES, ROLES, ZONE_PRIVACIES } from "@xom/protocol/enums";
import { SECOND_MS } from "./limits.ts";

/** Vai trò trong xóm: `owner`, `admin`, `member`, `guest`. Lấy từ `ROLES` của protocol. */
export type Role = (typeof ROLES)[number];
/** Quyền riêng tư của zone: `open` (thành viên nào cũng vào) hoặc `private` (chỉ người có trong `zone_access`). */
export type ZonePrivacy = (typeof ZONE_PRIVACIES)[number];
/** Kết quả một lần xin vào (knock) đã được quyết định. Lấy từ `KNOCK_OUTCOMES` của protocol. */
export type KnockOutcome = (typeof KNOCK_OUTCOMES)[number];

/** Không ai trả lời trong 60 giây (ms) thì xin vào hết hạn, tương đương từ chối (đề xuất, ghi trong _decisions). */
export const KNOCK_TTL_MS = 60 * SECOND_MS;
/** Bị từ chối hoặc hết hạn thì 30 giây (ms) sau mới xin lại được cùng zone (đề xuất). */
export const KNOCK_RETRY_AFTER_MS = 30 * SECOND_MS;
/** Số lần xin vào tối đa vào cùng một zone trong {@link KNOCK_WINDOW_MS}: 3 lần (đề xuất). */
export const KNOCK_MAX_PER_WINDOW = 3;
/** Cửa sổ đếm {@link KNOCK_MAX_PER_WINDOW}: 5 phút, tính bằng ms (đề xuất). */
export const KNOCK_WINDOW_MS = 5 * 60 * SECOND_MS;
/** Được chấp nhận thì có 60 giây (ms) để bước vào (vé đi qua, spec 04 §8); quá hạn phải xin lại (đề xuất). */
export const KNOCK_ADMIT_TTL_MS = 60 * SECOND_MS;

/** Một lần xin vào (knock) vào zone đang khoá, dạng tối thiểu để các hàm quyết định dùng. */
export interface Knock {
  /** Lúc gửi xin vào, epoch ms. */
  createdAt: number;
  /** Kết quả đã quyết định; `null` nếu chưa ai trả lời. */
  outcome: KnockOutcome | null;
  /** Lúc có kết quả, epoch ms; `null` nếu chưa có. */
  resolvedAt: number | null;
}

/** Lúc xin vào hết hạn (epoch ms) = `createdAt` + {@link KNOCK_TTL_MS}. */
export function knockExpiresAt(createdAt: number): number {
  return createdAt + KNOCK_TTL_MS;
}

/** Trạng thái hiệu lực của một lần xin vào tại `now`: `pending` (đang chờ), hoặc kết quả đã có, hoặc `expired` nếu quá hạn mà chưa ai trả lời. */
export function knockStatus(k: Knock, now: number): "pending" | KnockOutcome {
  if (k.outcome) return k.outcome;
  return now >= knockExpiresAt(k.createdAt) ? "expired" : "pending";
}

/** Có được gửi xin vào mới không, dựa trên các lần xin cùng zone gần đây của chính user. Không được nếu đang có lần chờ, đã đủ {@link KNOCK_MAX_PER_WINDOW}, hoặc chưa qua {@link KNOCK_RETRY_AFTER_MS}; khi đó trả `retryAt` (epoch ms). */
export function canKnock(
  recent: readonly Knock[],
  now: number,
): { ok: true } | { ok: false; retryAt: number } {
  const inWindow = recent.filter((k) => now - k.createdAt < KNOCK_WINDOW_MS);
  for (const k of recent)
    if (knockStatus(k, now) === "pending") return { ok: false, retryAt: knockExpiresAt(k.createdAt) };
  if (inWindow.length >= KNOCK_MAX_PER_WINDOW) {
    const oldest = Math.min(...inWindow.map((k) => k.createdAt));
    return { ok: false, retryAt: oldest + KNOCK_WINDOW_MS };
  }
  let lastEnd = -Infinity;
  for (const k of recent) {
    const st = knockStatus(k, now);
    if (st === "declined" || st === "expired") {
      const end = k.resolvedAt ?? knockExpiresAt(k.createdAt);
      lastEnd = Math.max(lastEnd, end);
    }
  }
  if (now < lastEnd + KNOCK_RETRY_AFTER_MS) return { ok: false, retryAt: lastEnd + KNOCK_RETRY_AFTER_MS };
  return { ok: true };
}

/**
 * Quyết định cho avatar vào zone: cho vào (`notifyInside` = có báo người trong zone) hoặc không, kèm lý do và việc có được xin vào (`canKnock`).
 * - `private`: zone riêng tư mà user không có quyền
 * - `locked`: zone đang khoá phòng
 * - `meetup_invited_only`: đang có sự kiện chỉ dành cho khách mời
 */
export type EntryDecision =
  | { allow: true; notifyInside: boolean }
  | { allow: false; reason: "private" | "locked" | "meetup_invited_only"; canKnock: boolean };

/**
 * Quyết định avatar có được vào zone không. World gọi khi avatar chạm ranh giới zone.
 * Thứ tự xét: zone private, sự kiện riêng đang giữ chỗ, rồi khoá phòng. Owner/admin luôn vào được (và báo người trong zone nếu zone đang khoá).
 */
export function decideZoneEntry(input: {
  role: Role;
  privacy: ZonePrivacy;
  /** Có trong `zone_access`. */
  hasZoneAccess: boolean;
  locked: boolean;
  /** Đã được chấp nhận xin vào và còn hạn. */
  admitted: boolean;
  /** Đang có sự kiện `invited` diễn ra trong zone và có giữ chỗ zone. */
  liveInvitedOnlyMeetup: boolean;
  /** User là chủ hoặc khách mời (hoặc RSVP "yes" với sự kiện `members`) của sự kiện đang diễn ra ở zone này. */
  isLiveMeetupInvitee: boolean;
}): EntryDecision {
  const staff = input.role === "owner" || input.role === "admin";
  if (input.privacy === "private" && !staff && !input.hasZoneAccess)
    return { allow: false, reason: "private", canKnock: false };
  if (input.liveInvitedOnlyMeetup && !staff && !input.isLiveMeetupInvitee)
    return { allow: false, reason: "meetup_invited_only", canKnock: false };
  if (input.locked) {
    if (staff) return { allow: true, notifyInside: true };
    if (input.isLiveMeetupInvitee || input.admitted) return { allow: true, notifyInside: false };
    return { allow: false, reason: "locked", canKnock: true };
  }
  return { allow: true, notifyInside: false };
}

/** Khoá phòng còn giữ không: còn giữ khi zone còn người (`peopleInZone` > 0). Hết người thì khoá tự mở và các lần xin vào đang chờ chuyển `cancelled`. */
export function lockSurvives(peopleInZone: number): boolean {
  return peopleInZone > 0;
}
