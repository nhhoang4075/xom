import type { KNOCK_OUTCOMES, ROLES, ZONE_PRIVACIES } from "@xom/protocol/enums";
import { SECOND_MS } from "./limits.ts";

export type Role = (typeof ROLES)[number];
export type ZonePrivacy = (typeof ZONE_PRIVACIES)[number];
export type KnockOutcome = (typeof KNOCK_OUTCOMES)[number];

export function canEnterPrivateZone(role: Role, hasZoneAccess: boolean): boolean {
  return role === "owner" || role === "admin" || hasZoneAccess;
}

export const SHARED_ZONE_KEYS: readonly string[] = ["pantry", "focus", "quiet-corner"];

export function isLockableZone(mapKey: string): boolean {
  return !SHARED_ZONE_KEYS.includes(mapKey);
}

export const KNOCK_TTL_MS = 60 * SECOND_MS;
export const KNOCK_RETRY_AFTER_MS = 30 * SECOND_MS;
export const KNOCK_MAX_PER_WINDOW = 3;
export const KNOCK_WINDOW_MS = 5 * 60 * SECOND_MS;
export const KNOCK_ADMIT_TTL_MS = 60 * SECOND_MS;

export interface Knock {
  createdAt: number;
  outcome: KnockOutcome | null;
  resolvedAt: number | null;
}

export function knockExpiresAt(createdAt: number): number {
  return createdAt + KNOCK_TTL_MS;
}

export function knockStatus(k: Knock, now: number): "pending" | KnockOutcome {
  if (k.outcome) return k.outcome;
  return now >= knockExpiresAt(k.createdAt) ? "expired" : "pending";
}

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

export function decideZoneEntry(input: {
  role: Role;
  privacy: ZonePrivacy;
  hasZoneAccess: boolean;
  locked: boolean;
  admitted: boolean;
  liveInvitedOnlyMeetup: boolean;
  isLiveMeetupInvitee: boolean;
}): EntryDecision {
  const staff = input.role === "owner" || input.role === "admin";
  if (input.privacy === "private" && !canEnterPrivateZone(input.role, input.hasZoneAccess))
    return { allow: false, reason: "private", canKnock: false };
  const deniedByPrivateMeetup = input.liveInvitedOnlyMeetup && !staff && !input.isLiveMeetupInvitee;
  if (input.locked) {
    if (input.isLiveMeetupInvitee) return { allow: true, notifyInside: false };
    if (deniedByPrivateMeetup) return { allow: false, reason: "meetup_invited_only", canKnock: false };
    if (input.admitted) return { allow: true, notifyInside: false };
    return { allow: false, reason: "locked", canKnock: true };
  }
  if (deniedByPrivateMeetup) return { allow: false, reason: "meetup_invited_only", canKnock: false };
  return { allow: true, notifyInside: false };
}

export function lockSurvives(peopleInZone: number): boolean {
  return peopleInZone > 0;
}
