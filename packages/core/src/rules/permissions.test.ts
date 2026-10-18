import { describe, expect, test } from "bun:test";
import { ROLES } from "../../../protocol/src/enums.ts";
import { can, PERMISSION_ACTIONS } from "./permissions.ts";

describe("can", () => {
  test("mọi hành động trả boolean cho mọi vai trò", () => {
    for (const r of ROLES) for (const a of PERMISSION_ACTIONS) expect(typeof can(r, a)).toBe("boolean");
  });
  test("đổi tên/cài đặt zone: chỉ owner, admin", () => {
    expect(can("owner", "zone.rename")).toBe(true);
    expect(can("admin", "zone.configure")).toBe(true);
    expect(can("member", "zone.rename")).toBe(false);
    expect(can("member", "zone.rename", { isLiveMeetupHost: true })).toBe(false);
  });
  test("khoá phòng: người trong zone open, không phải guest", () => {
    expect(can("member", "zone.lock", { inZone: true, zonePrivacy: "open" })).toBe(true);
    expect(can("member", "zone.lock", { inZone: false })).toBe(false);
    expect(can("guest", "zone.lock", { inZone: true })).toBe(false);
    expect(can("member", "zone.lock", { inZone: true, zonePrivacy: "private" })).toBe(false);
  });
  test("trả lời xin vào: ai trong zone cũng được", () => {
    expect(can("guest", "zone.answer_knock", { inZone: true })).toBe(true);
    expect(can("owner", "zone.answer_knock", { inZone: false })).toBe(false);
  });
  test("vào thẳng phòng khoá", () => {
    expect(can("admin", "zone.bypass_lock")).toBe(true);
    expect(can("member", "zone.bypass_lock")).toBe(false);
    expect(can("member", "zone.bypass_lock", { isLiveMeetupInvitee: true })).toBe(true);
    expect(can("member", "zone.bypass_lock", { isLiveMeetupInvitee: true, zonePrivacy: "private" })).toBe(
      false,
    );
  });
  test("mua từ quỹ: owner/admin, tới 500 Xu", () => {
    expect(can("admin", "fund.purchase", { price: 500 })).toBe(true);
    expect(can("admin", "fund.purchase", { price: 501 })).toBe(false);
    expect(can("member", "fund.purchase", { price: 30 })).toBe(false);
    expect(can("admin", "fund.purchase")).toBe(false);
  });
  test("bình chọn: thành viên có tài khoản ≥ 3 ngày", () => {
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
  });
  test("kick/ban theo bậc", () => {
    expect(can("admin", "member.kick", { targetRole: "member" })).toBe(true);
    expect(can("admin", "member.kick", { targetRole: "admin" })).toBe(false);
    expect(can("owner", "member.ban", { targetRole: "admin" })).toBe(true);
    expect(can("member", "member.kick", { targetRole: "guest" })).toBe(false);
  });
  test("đổi vai trò", () => {
    expect(can("owner", "member.set_role", { targetRole: "member", newRole: "admin" })).toBe(true);
    expect(can("admin", "member.set_role", { targetRole: "member", newRole: "admin" })).toBe(false);
    expect(can("admin", "member.set_role", { targetRole: "guest", newRole: "member" })).toBe(true);
    expect(can("owner", "member.set_role", { targetRole: "admin", newRole: "owner" })).toBe(false);
  });
  test("sự kiện", () => {
    expect(can("member", "meetup.create")).toBe(true);
    expect(can("guest", "meetup.create")).toBe(false);
    expect(can("member", "meetup.update", { isAuthor: true })).toBe(true);
    expect(can("member", "meetup.update")).toBe(false);
  });
  test("nhịp chung: người bật, admin, hoặc người trong zone khi người bật đã rời", () => {
    expect(can("member", "zone.rhythm_stop", { isRhythmStarter: true })).toBe(true);
    expect(can("member", "zone.rhythm_stop", { inZone: true, rhythmStarterInZone: true })).toBe(false);
    expect(can("member", "zone.rhythm_stop", { inZone: true, rhythmStarterInZone: false })).toBe(true);
  });
  test("khách ghé thăm chỉ viết sổ lưu bút", () => {
    expect(can("guest", "guestbook.write", { isVisitor: true })).toBe(true);
    expect(can("guest", "chat.send_space", { isVisitor: true })).toBe(false);
    expect(can("member", "guestbook.write")).toBe(false);
  });
  test("máy quay cần mọi người đồng ý", () => {
    expect(can("admin", "recorder.start", { allConsented: false })).toBe(false);
    expect(can("admin", "recorder.start", { allConsented: true })).toBe(true);
  });
});
