import { describe, expect, test } from "bun:test";
import { ROLES } from "@xom/protocol/enums";
import { can, canMuteMember, PERMISSION_ACTIONS } from "#src/rules/permissions.ts";

describe("can", () => {
  test("every action returns a boolean for every role", () => {
    for (const r of ROLES) for (const a of PERMISSION_ACTIONS) expect(typeof can(r, a)).toBe("boolean");
  });
  test("rename/configure zone: owner and admin only", () => {
    expect(can("owner", "zone.rename")).toBe(true);
    expect(can("admin", "zone.configure")).toBe(true);
    expect(can("member", "zone.rename")).toBe(false);
    expect(can("member", "zone.rename", { isLiveMeetupHost: true })).toBe(false);
  });
  test("lock room: a person inside an open zone, not a guest", () => {
    expect(can("member", "zone.lock", { inZone: true, zonePrivacy: "open" })).toBe(true);
    expect(can("member", "zone.lock", { inZone: false })).toBe(false);
    expect(can("guest", "zone.lock", { inZone: true })).toBe(false);
    expect(can("member", "zone.lock", { inZone: true, zonePrivacy: "private" })).toBe(false);
    expect(can("member", "zone.lock", { inZone: true, zonePrivacy: "open", zoneLockable: false })).toBe(
      false,
    );
  });
  test("answer a knock: anyone inside the zone", () => {
    expect(can("guest", "zone.answer_knock", { inZone: true })).toBe(true);
    expect(can("owner", "zone.answer_knock", { inZone: false })).toBe(false);
  });
  test("enter a locked room directly", () => {
    expect(can("owner", "zone.bypass_lock")).toBe(false);
    expect(can("admin", "zone.bypass_lock")).toBe(false);
    expect(can("member", "zone.bypass_lock")).toBe(false);
    expect(can("owner", "zone.bypass_lock", { isLiveMeetupInvitee: true })).toBe(true);
    expect(can("admin", "zone.bypass_lock", { isLiveMeetupInvitee: true })).toBe(true);
    expect(can("member", "zone.bypass_lock", { isLiveMeetupInvitee: true })).toBe(true);
    expect(can("guest", "zone.bypass_lock", { isLiveMeetupInvitee: true })).toBe(true);
    expect(can("member", "zone.bypass_lock", { isLiveMeetupInvitee: true, zonePrivacy: "private" })).toBe(
      false,
    );
  });
  test("buy from fund: owner/admin, up to 500 Xu", () => {
    expect(can("admin", "fund.purchase", { price: 500 })).toBe(true);
    expect(can("admin", "fund.purchase", { price: 501 })).toBe(false);
    expect(can("member", "fund.purchase", { price: 30 })).toBe(false);
    expect(can("admin", "fund.purchase")).toBe(false);
  });
  test("vote: members with an account of at least 3 days", () => {
    expect(can("member", "vote.cast", { accountAgeDays: 3 })).toBe(true);
    expect(can("member", "vote.cast", { accountAgeDays: 2 })).toBe(false);
    expect(can("guest", "vote.cast", { accountAgeDays: 30 })).toBe(false);
  });
  test("file", () => {
    expect(can("member", "file.upload")).toBe(true);
    expect(can("guest", "file.upload")).toBe(false);
    expect(can("member", "file.upload", { zonePrivacy: "private" })).toBe(false);
    expect(can("member", "file.delete", { isAuthor: true })).toBe(true);
    expect(can("member", "file.delete")).toBe(false);
    expect(can("admin", "file.delete")).toBe(true);
    expect(can("owner", "file.restore")).toBe(true);
    expect(can("admin", "file.restore")).toBe(true);
    expect(can("member", "file.restore", { isAuthor: true })).toBe(false);
    expect(can("guest", "file.restore")).toBe(false);
    expect(can("owner", "file.purge")).toBe(true);
    expect(can("admin", "file.purge")).toBe(true);
    expect(can("member", "file.purge", { isAuthor: true })).toBe(false);
    expect(can("guest", "file.purge")).toBe(false);
  });
  test("kick/ban by rank", () => {
    expect(can("admin", "member.kick", { targetRole: "member" })).toBe(true);
    expect(can("admin", "member.kick", { targetRole: "admin" })).toBe(false);
    expect(can("owner", "member.ban", { targetRole: "admin" })).toBe(true);
    expect(can("member", "member.kick", { targetRole: "guest" })).toBe(false);
  });
  test("mute other people by role and live event host status", () => {
    for (const targetRole of ["admin", "member", "guest"] as const) {
      expect(can("owner", "member.mute", { targetRole })).toBe(true);
    }
    expect(can("admin", "member.mute", { targetRole: "owner" })).toBe(false);
    expect(can("admin", "member.mute", { targetRole: "admin" })).toBe(false);
    expect(can("admin", "member.mute", { targetRole: "member" })).toBe(true);
    expect(can("admin", "member.mute", { targetRole: "guest" })).toBe(true);
    expect(can("member", "member.mute", { targetRole: "member" })).toBe(false);
    expect(can("guest", "member.mute", { targetRole: "guest" })).toBe(false);
    expect(can("member", "member.mute", { targetRole: "member", isLiveMeetupHost: true })).toBe(true);
    expect(can("member", "member.mute", { targetRole: "guest", isLiveMeetupHost: true })).toBe(true);
    expect(can("guest", "member.mute", { targetRole: "member", isLiveMeetupHost: true })).toBe(true);
    expect(can("member", "member.mute", { targetRole: "admin", isLiveMeetupHost: true })).toBe(false);
    expect(can("member", "member.mute", { targetRole: "owner", isLiveMeetupHost: true })).toBe(false);
  });
  test("mute permission uses the target's live event zone and excludes self", () => {
    const liveMeetups = [
      { hostUserId: "host", zoneId: "zone-a", startsAt: 10, endsAt: 20 },
      { hostUserId: "other-host", zoneId: "zone-b", startsAt: 10, endsAt: 20 },
    ];
    const mayMute = (overrides: Partial<Parameters<typeof canMuteMember>[0]> = {}) =>
      canMuteMember({
        byUserId: "host",
        byRole: "member",
        targetUserId: "target",
        targetRole: "guest",
        targetZoneId: "zone-a",
        liveMeetups,
        now: 15,
        ...overrides,
      });

    expect(mayMute()).toBe(true);
    expect(mayMute({ targetRole: "admin" })).toBe(false);
    expect(mayMute({ targetRole: "owner" })).toBe(false);
    expect(mayMute({ targetZoneId: "zone-b" })).toBe(false);
    expect(mayMute({ targetZoneId: null })).toBe(false);
    expect(mayMute({ now: 10 })).toBe(true);
    expect(mayMute({ now: 20 })).toBe(false);
    expect(mayMute({ targetUserId: "host" })).toBe(false);
    expect(mayMute({ byRole: "owner", targetRole: "guest", targetZoneId: null, liveMeetups: [] })).toBe(true);
    expect(mayMute({ byRole: "admin", targetRole: "admin", targetZoneId: null, liveMeetups: [] })).toBe(
      false,
    );
  });
  test("change role", () => {
    expect(can("owner", "member.set_role", { targetRole: "member", newRole: "admin" })).toBe(true);
    expect(can("admin", "member.set_role", { targetRole: "member", newRole: "admin" })).toBe(false);
    expect(can("admin", "member.set_role", { targetRole: "guest", newRole: "member" })).toBe(true);
    expect(can("owner", "member.set_role", { targetRole: "admin", newRole: "owner" })).toBe(false);
  });
  test("meetup", () => {
    expect(can("member", "meetup.create")).toBe(true);
    expect(can("guest", "meetup.create")).toBe(false);
    expect(can("member", "meetup.update", { isAuthor: true })).toBe(true);
    expect(can("member", "meetup.update")).toBe(false);
  });
  test("shared rhythm: the starter, admins, or people in the zone when the starter has left", () => {
    expect(can("member", "zone.rhythm_stop", { isRhythmStarter: true })).toBe(true);
    expect(can("member", "zone.rhythm_stop", { inZone: true, rhythmStarterInZone: true })).toBe(false);
    expect(can("member", "zone.rhythm_stop", { inZone: true, rhythmStarterInZone: false })).toBe(true);
  });
  test("a visitor can only write in the guestbook", () => {
    expect(can("guest", "guestbook.write", { isVisitor: true })).toBe(true);
    expect(can("guest", "chat.send_space", { isVisitor: true })).toBe(false);
    expect(can("member", "guestbook.write")).toBe(false);
  });
  test("the recorder needs everyone's consent", () => {
    expect(can("admin", "recorder.start", { allConsented: false })).toBe(false);
    expect(can("admin", "recorder.start", { allConsented: true })).toBe(true);
  });
});
