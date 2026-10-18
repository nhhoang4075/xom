/** Types of the protocol DTOs (the protocol package exports the zod schemas; types are inferred here). */
import type * as P from "@xom/protocol";
import type { z } from "zod";

/** Kiểu của `P.Me`: hồ sơ của chính người đang đăng nhập (kèm email, diện mạo, cờ `needsOnboarding`). */
export type Me = z.infer<typeof P.Me>;
/** Kiểu của `P.AuthResult`: kết quả đăng nhập/làm mới, gồm AccessToken, hạn dùng và `Me`. */
export type AuthResult = z.infer<typeof P.AuthResult>;
/**
 * Kiểu của `P.UpdateMeRequest`: các trường hồ sơ được sửa (`PATCH /me`), trường nào vắng thì giữ nguyên.
 */
export type UpdateMeRequest = z.infer<typeof P.UpdateMeRequest>;
/**
 * Kiểu của `P.Space`: thông tin một xóm trả cho client (tên, cấp, sao, số thành viên, vai trò của người xem).
 */
export type Space = z.infer<typeof P.Space>;
/** Kiểu của `P.CreateSpaceRequest`: dữ liệu tạo xóm mới (tên, mô tả, chế độ hiển thị, khoá mẫu xóm). */
export type CreateSpaceRequest = z.infer<typeof P.CreateSpaceRequest>;
/** Kiểu của `P.Member`: một thành viên của xóm (hồ sơ tóm tắt, vai trò, ngày tham gia). */
export type Member = z.infer<typeof P.Member>;
/** Kiểu của `P.Invite`: một lời mời vào xóm (mã, link, vai trò, số lượt dùng, hạn). */
export type Invite = z.infer<typeof P.Invite>;
/** Kiểu của `P.InvitePreview`: thông tin xem trước lời mời cho người chưa vào xóm, kèm cờ `valid`. */
export type InvitePreview = z.infer<typeof P.InvitePreview>;
/** Kiểu của `P.CreateInviteRequest`: vai trò, số lượt tối đa và thời hạn khi tạo lời mời. */
export type CreateInviteRequest = z.infer<typeof P.CreateInviteRequest>;
/**
 * Kiểu của `P.ConnectionTokenResponse`: ConnectionToken dùng một lần, URL của world và thời điểm hết hạn.
 */
export type ConnectionTokenResponse = z.infer<typeof P.ConnectionTokenResponse>;
/** Kiểu của `P.Profile`: hồ sơ công khai của một user (trang cá nhân). */
export type Profile = z.infer<typeof P.Profile>;
/** Kiểu của `P.UserSettings`: cài đặt tài khoản (server, bảng user_settings). */
export type UserSettings = z.infer<typeof P.UserSettings>;
/** Kiểu của `P.UpdateUserSettingsRequest`: PATCH từng phần cài đặt tài khoản. */
export type UpdateUserSettingsRequest = z.infer<typeof P.UpdateUserSettingsRequest>;
