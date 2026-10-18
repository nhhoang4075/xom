/**
 * Ma trận quyền: vai trò × hành động. Bảng đọc được cho người nằm ở spec/02-domain.md §2;
 * khi sửa một trong hai thì sửa cả hai (test `permissions.test.ts` khoá các ô quan trọng).
 * Server luôn gọi `can` trước khi làm; client chỉ dùng để ẩn/hiện nút.
 */

import { NEW_ACCOUNT_DAYS } from "./economy.ts";
import { requiresVote } from "./purchase.ts";
import type { Role } from "./zone.ts";

/** Vai trò trong xóm (`owner`, `admin`, `member`, `guest`), re-export từ `zone.ts` để dùng cùng ma trận quyền. */
export type { Role };

/**
 * Danh sách mọi hành động có kiểm quyền, dạng `nhóm.hành_động`. Nhóm: `space` (xóm), `member` (thành viên), `zone` (phòng), `fund`/`vote`/`item`/`recorder` (kinh tế, đồ vật), `file` (tài liệu), `meetup` (sự kiện), `chat`, `guestbook` (sổ lưu bút).
 * Bảng ai làm được gì: spec/02 §2; luật cụ thể nằm ở `RULES`, gọi qua {@link can}.
 */
export const PERMISSION_ACTIONS = [
  // space
  "space.update", // tên, mô tả, ảnh, visibility
  "space.delete",
  "space.transfer",
  "space.change_template",
  "space.view_stats",
  "space.view_ledger", // Sổ quỹ
  // thành viên
  "member.invite",
  "member.set_role",
  "member.kick",
  "member.ban",
  "member.mute", // tắt mic người khác trong media room
  "member.report",
  // zone
  "zone.rename",
  "zone.configure", // privacy, mode
  "zone.manage_access", // zone_access
  "zone.edit_map", // trình chỉnh map: vẽ zone, đặt đồ hàng loạt
  "zone.lock",
  "zone.unlock",
  "zone.knock",
  "zone.answer_knock",
  "zone.bypass_lock", // vào thẳng phòng đang khoá
  "zone.stage_speak",
  "zone.stage_manage",
  "zone.rhythm_start",
  "zone.rhythm_stop",
  // kinh tế, đồ vật
  "fund.contribute",
  "fund.purchase", // mua thẳng từ quỹ (≤ 500 Xu)
  "vote.create", // đề xuất mua món > 500 Xu, hoặc bắt đầu công trình
  "vote.cast",
  "item.place",
  "item.move",
  "item.store", // cất vào kho của xóm
  "item.upgrade",
  "recorder.start",
  // file
  "file.view",
  "file.upload",
  "file.delete",
  "file.pin",
  "file.report",
  "file.hide",
  // lịch
  "meetup.view",
  "meetup.create",
  "meetup.update", // sửa, huỷ
  "meetup.reserve_zone",
  "meetup.rsvp",
  // chat, nội dung
  "chat.send_space",
  "chat.send_zone",
  "chat.delete_others",
  "guestbook.write",
  "guestbook.delete",
] as const;

/** Một hành động trong {@link PERMISSION_ACTIONS}, ví dụ `zone.lock`, `item.place`. */
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

/** Ngữ cảnh bổ sung cho {@link can}: các điều kiện ngoài vai trò (đang ở trong zone không, có phải tác giả không, vai trò người bị tác động…). Mọi trường đều tuỳ chọn; thiếu trường thì điều kiện coi là không thoả. */
export interface PermissionCtx {
  /** Người làm là chủ của tài nguyên: người tải file, chủ sự kiện, người viết tin… */
  isAuthor?: boolean;
  /** Đang đứng trong zone liên quan (theo vị trí server giữ). */
  inZone?: boolean;
  /** Quyền riêng tư của zone liên quan (`open` hoặc `private`). */
  zonePrivacy?: "open" | "private";
  /** Có trong `zone_access` của zone liên quan. */
  hasZoneAccess?: boolean;
  /** Vai trò của người bị tác động (kick, ban, đổi vai trò…). */
  targetRole?: Role;
  /** Vai trò mới khi `member.set_role`. */
  newRole?: Role;
  /** Tuổi tài khoản (ngày). Dưới `NEW_ACCOUNT_DAYS` thì không được tạo/bỏ phiếu bình chọn. */
  accountAgeDays?: number;
  /** Giá món (Xu) khi `fund.purchase`; quá ngưỡng bình chọn thì không mua thẳng được. */
  price?: number;
  /** Là chủ/khách mời của sự kiện đang diễn ra ở zone này. */
  isLiveMeetupInvitee?: boolean;
  /** Là chủ của sự kiện đang diễn ra ở zone này. */
  isLiveMeetupHost?: boolean;
  /** Là người bật nhịp chung của zone. */
  isRhythmStarter?: boolean;
  /** Người bật nhịp chung còn đang ở trong zone hay không. */
  rhythmStarterInZone?: boolean;
  /** Cài đặt space: cho thành viên tạo lời mời (mặc định bật, đề xuất). */
  membersCanInvite?: boolean;
  /** Được người điều hành mời lên sân khấu. */
  invitedToStage?: boolean;
  /** Mọi người trong zone đã đồng ý ghi hình. */
  allConsented?: boolean;
  /** Không phải thành viên (khách ghé space công khai), dùng cho sổ lưu bút. */
  isVisitor?: boolean;
}

const RANK: Record<Role, number> = { owner: 3, admin: 2, member: 1, guest: 0 };

/** Vai trò `a` có cao hơn `b` không (owner > admin > member > guest). Dùng để chặn kick/ban/mute người ngang hoặc cao hơn. */
export function outranks(a: Role, b: Role): boolean {
  return RANK[a] > RANK[b];
}

const isStaff = (r: Role) => r === "owner" || r === "admin";
const isMember = (r: Role) => r !== "guest";
const zoneOk = (c: PermissionCtx) => c.zonePrivacy !== "private" || c.hasZoneAccess === true;
const matureAccount = (c: PermissionCtx) => (c.accountAgeDays ?? 0) >= NEW_ACCOUNT_DAYS;

type Rule = (role: Role, ctx: PermissionCtx) => boolean;

const RULES: Record<PermissionAction, Rule> = {
  "space.update": (r) => isStaff(r),
  "space.delete": (r) => r === "owner",
  "space.transfer": (r) => r === "owner",
  "space.change_template": (r) => r === "owner",
  "space.view_stats": (r) => isStaff(r),
  "space.view_ledger": (r) => isMember(r),

  "member.invite": (r, c) => isStaff(r) || (r === "member" && c.membersCanInvite !== false),
  // Owner đặt được mọi vai trò trừ owner (chuyển chủ dùng space.transfer); Admin chỉ đổi member ↔ guest.
  "member.set_role": (r, c) => {
    if (!c.targetRole || !c.newRole || c.newRole === "owner" || c.targetRole === "owner") return false;
    if (r === "owner") return true;
    if (r === "admin") return outranks(r, c.targetRole) && outranks(r, c.newRole);
    return false;
  },
  "member.kick": (r, c) => isStaff(r) && c.targetRole !== undefined && outranks(r, c.targetRole),
  "member.ban": (r, c) => isStaff(r) && c.targetRole !== undefined && outranks(r, c.targetRole),
  "member.mute": (r, c) =>
    (isStaff(r) && c.targetRole !== undefined && outranks(r, c.targetRole)) ||
    (c.isLiveMeetupHost === true && c.targetRole !== undefined && !isStaff(c.targetRole)),
  "member.report": () => true,

  "zone.rename": (r) => isStaff(r),
  "zone.configure": (r) => isStaff(r),
  "zone.manage_access": (r) => isStaff(r),
  "zone.edit_map": (r) => isStaff(r),
  "zone.lock": (r, c) => isMember(r) && c.inZone === true && c.zonePrivacy !== "private",
  "zone.unlock": (r, c) => isStaff(r) || (isMember(r) && c.inZone === true),
  "zone.knock": (_r, c) => c.inZone !== true,
  "zone.answer_knock": (_r, c) => c.inZone === true,
  "zone.bypass_lock": (r, c) => (isStaff(r) || c.isLiveMeetupInvitee === true) && zoneOk(c),
  "zone.stage_speak": (r, c) => isStaff(r) || c.isLiveMeetupHost === true || c.invitedToStage === true,
  "zone.stage_manage": (r, c) => isStaff(r) || c.isLiveMeetupHost === true,
  "zone.rhythm_start": (r, c) => isMember(r) && c.inZone === true,
  "zone.rhythm_stop": (r, c) =>
    isStaff(r) || c.isRhythmStarter === true || (c.inZone === true && c.rhythmStarterInZone === false),

  "fund.contribute": (r) => isMember(r),
  "fund.purchase": (r, c) => isStaff(r) && c.price !== undefined && !requiresVote(c.price),
  "vote.create": (r, c) => isMember(r) && matureAccount(c),
  "vote.cast": (r, c) => isMember(r) && matureAccount(c),
  "item.place": (r) => isStaff(r),
  "item.move": (r) => isStaff(r),
  "item.store": (r) => isStaff(r),
  "item.upgrade": (r) => isStaff(r),
  "recorder.start": (r, c) => (isStaff(r) || c.isLiveMeetupHost === true) && c.allConsented === true,

  "file.view": (r, c) => zoneOk(c) && (isMember(r) || r === "guest"),
  "file.upload": (r, c) => isMember(r) && zoneOk(c),
  "file.delete": (r, c) => isStaff(r) || (c.isAuthor === true && isMember(r)),
  "file.pin": (r) => isStaff(r),
  "file.report": () => true,
  "file.hide": (r) => isStaff(r),

  "meetup.view": (r, c) =>
    isStaff(r) || c.isLiveMeetupInvitee === true || c.isAuthor === true || c.zonePrivacy !== "private",
  "meetup.create": (r) => isMember(r),
  "meetup.update": (r, c) => isStaff(r) || (c.isAuthor === true && isMember(r)),
  "meetup.reserve_zone": (r, c) => isMember(r) && zoneOk(c),
  "meetup.rsvp": () => true,

  "chat.send_space": () => true,
  "chat.send_zone": (_r, c) => c.inZone === true,
  "chat.delete_others": (r) => isStaff(r),
  "guestbook.write": (_r, c) => c.isVisitor === true,
  "guestbook.delete": (r) => isStaff(r),
};

/**
 * Vai trò `role` có được làm `action` trong ngữ cảnh `ctx` không. Server luôn gọi trước khi làm; client chỉ dùng để ẩn/hiện nút.
 * `role` là vai trò trong space; khách ghé space công khai (chưa là thành viên) truyền `guest` + `isVisitor`.
 * `meetup.view` với sự kiện riêng: caller truyền `zonePrivacy: "private"` để biểu thị "sự kiện riêng".
 */
export function can(role: Role, action: PermissionAction, ctx: PermissionCtx = {}): boolean {
  if (ctx.isVisitor && action !== "guestbook.write" && action !== "member.report" && action !== "file.report")
    return false;
  return RULES[action](role, ctx);
}
