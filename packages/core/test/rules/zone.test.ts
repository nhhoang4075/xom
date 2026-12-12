import { describe, expect, test } from "bun:test";
import {
  canKnock,
  decideZoneEntry,
  isLockableZone,
  KNOCK_TTL_MS,
  knockStatus,
  lockSurvives,
} from "#src/rules/zone.ts";

const S = 1000;
const base = {
  role: "member" as const,
  privacy: "open" as const,
  hasZoneAccess: false,
  locked: false,
  admitted: false,
  liveInvitedOnlyMeetup: false,
  isLiveMeetupInvitee: false,
};

describe("knock", () => {
  test("expires after 60 seconds", () => {
    expect(knockStatus({ createdAt: 0, outcome: null, resolvedAt: null }, KNOCK_TTL_MS - 1)).toBe("pending");
    expect(knockStatus({ createdAt: 0, outcome: null, resolvedAt: null }, KNOCK_TTL_MS)).toBe("expired");
    expect(knockStatus({ createdAt: 0, outcome: "accepted", resolvedAt: 5 * S }, 999 * S)).toBe("accepted");
  });
  test("no new knock while one is pending", () => {
    expect(canKnock([{ createdAt: 0, outcome: null, resolvedAt: null }], 10 * S)).toEqual({
      ok: false,
      retryAt: 60 * S,
    });
  });
  test("declined: wait 30 seconds", () => {
    const k = [{ createdAt: 0, outcome: "declined" as const, resolvedAt: 10 * S }];
    expect(canKnock(k, 39 * S)).toEqual({ ok: false, retryAt: 40 * S });
    expect(canKnock(k, 40 * S)).toEqual({ ok: true });
  });
  test("at most 3 times per 5 minutes", () => {
    const k = [0, 100, 200].map((t) => ({
      createdAt: t * S,
      outcome: "cancelled" as const,
      resolvedAt: t * S + 1,
    }));
    expect(canKnock(k, 250 * S)).toEqual({ ok: false, retryAt: 300 * S });
    expect(canKnock(k, 300 * S)).toEqual({ ok: true });
  });
  test("the lock opens when nobody is left", () => {
    expect(lockSurvives(0)).toBe(false);
    expect(lockSurvives(1)).toBe(true);
  });
});

describe("decideZoneEntry", () => {
  test("an open zone is not locked", () =>
    expect(decideZoneEntry(base)).toEqual({ allow: true, notifyInside: false }));
  test("private without access", () =>
    expect(decideZoneEntry({ ...base, privacy: "private" })).toEqual({
      allow: false,
      reason: "private",
      canKnock: false,
    }));
  test("private with zone_access", () =>
    expect(decideZoneEntry({ ...base, privacy: "private", hasZoneAccess: true }).allow).toBe(true));
  test("owner and admin may still enter a private zone", () => {
    for (const role of ["owner", "admin"] as const)
      expect(decideZoneEntry({ ...base, role, privacy: "private" })).toEqual({
        allow: true,
        notifyInside: false,
      });
  });
  test("locked: members must knock", () =>
    expect(decideZoneEntry({ ...base, locked: true })).toEqual({
      allow: false,
      reason: "locked",
      canKnock: true,
    }));
  test("locked: accepted knock enters", () =>
    expect(decideZoneEntry({ ...base, locked: true, admitted: true }).allow).toBe(true));
  test("locked: owner and admin must ask to enter", () => {
    for (const role of ["owner", "admin"] as const)
      expect(decideZoneEntry({ ...base, role, locked: true })).toEqual({
        allow: false,
        reason: "locked",
        canKnock: true,
      });
  });
  test("locked: invitees of a live meetup enter directly", () =>
    expect(decideZoneEntry({ ...base, locked: true, isLiveMeetupInvitee: true })).toEqual({
      allow: true,
      notifyInside: false,
    }));
  test("a private meetup holding the zone: outsiders are blocked and cannot knock", () =>
    expect(decideZoneEntry({ ...base, liveInvitedOnlyMeetup: true })).toEqual({
      allow: false,
      reason: "meetup_invited_only",
      canKnock: false,
    }));
  test("a private meetup still blocks a knock pass while holding the locked zone", () =>
    expect(decideZoneEntry({ ...base, locked: true, admitted: true, liveInvitedOnlyMeetup: true })).toEqual({
      allow: false,
      reason: "meetup_invited_only",
      canKnock: false,
    }));
});

describe("lockable zones", () => {
  test("the coffee corner and the quiet corners are shared and cannot be locked", () => {
    expect(isLockableZone("pantry")).toBe(false);
    expect(isLockableZone("focus")).toBe(false);
    expect(isLockableZone("quiet-corner")).toBe(false);
    expect(isLockableZone("meeting-a")).toBe(true);
  });
});
