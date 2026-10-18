/**
 * Vào zone, khoá phòng, xin vào. Nguồn: spec/02-domain.md §4.3.
 * Trạng thái khoá/xin vào sống ở Redis (world ghi); hàm ở đây chỉ quyết định.
 */
import type { KNOCK_OUTCOMES, ROLES, ZONE_PRIVACIES } from "../../../protocol/src/enums.ts";
import { SECOND_MS } from "./limits.ts";

export type Role = (typeof ROLES)[number];
export type ZonePrivacy = (typeof ZONE_PRIVACIES)[number];
export type KnockOutcome = (typeof KNOCK_OUTCOMES)[number];

/** Không ai trả lời trong 60 giây thì xin vào hết hạn (= từ chối) (đề xuất đã ghi trong _decisions). */
export const KNOCK_TTL_MS = 60 * SECOND_MS;
/** Bị từ chối hoặc hết hạn thì 30 giây sau mới xin lại được cùng zone (đề xuất). */
export const KNOCK_RETRY_AFTER_MS = 30 * SECOND_MS;
/** Tối đa 3 lần xin vào cùng một zone trong 5 phút (đề xuất). */
export const KNOCK_MAX_PER_WINDOW = 3;
export const KNOCK_WINDOW_MS = 5 * 60 * SECOND_MS;
/** Được chấp nhận thì có 60 giây để bước vào (vé đi qua, spec 04 §8); quá thì phải xin lại (đề xuất). */
export const KNOCK_ADMIT_TTL_MS = 60 * SECOND_MS;

export interface Knock {
  createdAt: number;
  outcome: KnockOutcome | null;
  resolvedAt: number | null;
}

export function knockExpiresAt(createdAt: number): number {
  return createdAt + KNOCK_TTL_MS;
}

/** Trạng thái hiệu lực của một lần xin vào tại `now`. */
export function knockStatus(k: Knock, now: number): "pending" | KnockOutcome {
  if (k.outcome) return k.outcome;
  return now >= knockExpiresAt(k.createdAt) ? "expired" : "pending";
}

/** Có được gửi xin vào mới không, dựa trên các lần xin cùng zone gần đây của chính user. */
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

export type EntryDecision =
  | { allow: true; notifyInside: boolean }
  | { allow: false; reason: "private" | "locked" | "meetup_invited_only"; canKnock: boolean };

/**
 * World gọi khi avatar chạm ranh giới zone.
 * Thứ tự: zone private → sự kiện riêng đang giữ chỗ → khoá phòng.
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

/** Khoá tự mở khi zone không còn ai. Các lần xin vào đang chờ chuyển `cancelled`. */
export function lockSurvives(peopleInZone: number): boolean {
  return peopleInZone > 0;
}
