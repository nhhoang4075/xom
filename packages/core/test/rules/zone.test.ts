import { describe, expect, test } from "bun:test";
import { canKnock, decideZoneEntry, KNOCK_TTL_MS, knockStatus, lockSurvives } from "#src/rules/zone.ts";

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

describe("xin vào", () => {
  test("hết hạn sau 60 giây", () => {
    expect(knockStatus({ createdAt: 0, outcome: null, resolvedAt: null }, KNOCK_TTL_MS - 1)).toBe("pending");
    expect(knockStatus({ createdAt: 0, outcome: null, resolvedAt: null }, KNOCK_TTL_MS)).toBe("expired");
    expect(knockStatus({ createdAt: 0, outcome: "accepted", resolvedAt: 5 * S }, 999 * S)).toBe("accepted");
  });
  test("đang chờ thì không xin thêm", () => {
    expect(canKnock([{ createdAt: 0, outcome: null, resolvedAt: null }], 10 * S)).toEqual({
      ok: false,
      retryAt: 60 * S,
    });
  });
  test("bị từ chối: chờ 30 giây", () => {
    const k = [{ createdAt: 0, outcome: "declined" as const, resolvedAt: 10 * S }];
    expect(canKnock(k, 39 * S)).toEqual({ ok: false, retryAt: 40 * S });
    expect(canKnock(k, 40 * S)).toEqual({ ok: true });
  });
  test("tối đa 3 lần / 5 phút", () => {
    const k = [0, 100, 200].map((t) => ({
      createdAt: t * S,
      outcome: "cancelled" as const,
      resolvedAt: t * S + 1,
    }));
    expect(canKnock(k, 250 * S)).toEqual({ ok: false, retryAt: 300 * S });
    expect(canKnock(k, 300 * S)).toEqual({ ok: true });
  });
  test("khoá tự mở khi hết người", () => {
    expect(lockSurvives(0)).toBe(false);
    expect(lockSurvives(1)).toBe(true);
  });
});

describe("decideZoneEntry", () => {
  test("zone open không khoá", () =>
    expect(decideZoneEntry(base)).toEqual({ allow: true, notifyInside: false }));
  test("private không có quyền", () =>
    expect(decideZoneEntry({ ...base, privacy: "private" })).toEqual({
      allow: false,
      reason: "private",
      canKnock: false,
    }));
  test("private có zone_access", () =>
    expect(decideZoneEntry({ ...base, privacy: "private", hasZoneAccess: true }).allow).toBe(true));
  test("khoá: member phải xin vào", () =>
    expect(decideZoneEntry({ ...base, locked: true })).toEqual({
      allow: false,
      reason: "locked",
      canKnock: true,
    }));
  test("khoá: được chấp nhận thì vào", () =>
    expect(decideZoneEntry({ ...base, locked: true, admitted: true }).allow).toBe(true));
  test("khoá: admin vào thẳng, báo người trong phòng", () =>
    expect(decideZoneEntry({ ...base, role: "admin", locked: true })).toEqual({
      allow: true,
      notifyInside: true,
    }));
  test("khoá: khách mời sự kiện đang diễn ra vào thẳng", () =>
    expect(decideZoneEntry({ ...base, locked: true, isLiveMeetupInvitee: true })).toEqual({
      allow: true,
      notifyInside: false,
    }));
  test("sự kiện riêng giữ chỗ zone: người ngoài bị chặn, không xin vào được", () =>
    expect(decideZoneEntry({ ...base, liveInvitedOnlyMeetup: true })).toEqual({
      allow: false,
      reason: "meetup_invited_only",
      canKnock: false,
    }));
});
