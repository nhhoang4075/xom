/**
 * REST client for apps/api. The session is the httpOnly cookie `xom_rt` (credentials: "include"); on a 401 we
 * try `POST /auth/refresh` once (refresh tokens rotate, so concurrent refreshes share one call) and retry.
 */

import type {
  AuthResult,
  ConnectionTokenResponse,
  EmailLoginResult,
  Invite,
  InvitePreview,
  Me,
  Member,
  Profile,
  Space,
  UpdateMeRequest,
  UpdateUserSettingsRequest,
  UserSettings,
} from "@xom/protocol";
import { apiPath } from "@xom/protocol";

type Out<T extends { _output: unknown }> = T["_output"];
type In<T extends { _input: unknown }> = T["_input"];
/** Kiểu dữ liệu `Me` (hồ sơ người đang đăng nhập) mà API trả về. */
export type MeDto = Out<typeof Me>;
/** Kiểu dữ liệu `UpdateMeRequest` để sửa hồ sơ cá nhân. */
export type UpdateMeDto = In<typeof UpdateMeRequest>;
/** Kiểu dữ liệu `Profile` (hồ sơ công khai) mà API trả về. */
export type ProfileDto = Out<typeof Profile>;
/** Kiểu dữ liệu `UserSettings` (cài đặt tài khoản) mà API trả về. */
export type UserSettingsDto = Out<typeof UserSettings>;
/** Kiểu dữ liệu `UpdateUserSettingsRequest` để sửa cài đặt tài khoản. */
export type UpdateUserSettingsDto = In<typeof UpdateUserSettingsRequest>;
/** Kiểu dữ liệu `Space` (một xóm) mà API trả về. */
export type SpaceDto = Out<typeof Space>;
/** Kiểu dữ liệu `Member` (một thành viên của xóm) mà API trả về. */
export type MemberDto = Out<typeof Member>;
/** Kiểu dữ liệu `Invite` (một lời mời) mà API trả về. */
export type InviteDto = Out<typeof Invite>;
/** Kiểu dữ liệu xem trước lời mời (tên xóm, số thành viên, vai trò, còn hiệu lực không) mà API trả về. */
export type InvitePreviewDto = Out<typeof InvitePreview>;
/** Kiểu dữ liệu kết quả đăng nhập (access token và người dùng) mà API trả về. */
export type AuthResultDto = Out<typeof AuthResult>;
/** Kết quả đăng nhập bằng magic link: như `AuthResultDto`, thêm `redirectPath` (trang cần quay về, hoặc null). */
export type EmailLoginResultDto = Out<typeof EmailLoginResult>;
/** Kiểu dữ liệu trả về khi xin connection token: `connectionToken` dùng một lần và `worldUrl` để mở WebSocket. */
export type ConnectionTokenDto = Out<typeof ConnectionTokenResponse>;

/** One URL path segment from a value that came from the URL bar: never lets it add `/` or `..` to the path. */
const seg = (v: string) => encodeURIComponent(v);

/** Địa chỉ gốc của REST API (`NEXT_PUBLIC_API_URL`, mặc định `http://localhost:3001`), không có dấu `/` cuối. */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001").replace(/\/$/, "");

/** Lỗi khi API trả mã không thành công: `status` là mã HTTP, `code` là mã lỗi ứng dụng (ví dụ `not_found`), `message` là câu tiếng Việt hiển thị được. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

let refreshing: Promise<boolean> | null = null;

function refreshOnce(): Promise<boolean> {
  refreshing ??= fetch(`${API_URL}${apiPath("/auth/refresh")}`, { method: "POST", credentials: "include" })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** Tuỳ chọn của một lời gọi API: header thêm, và `version` khi gọi endpoint `/v2` trở lên (mặc định 1, spec/05 §10). */
interface RequestOptions {
  headers?: Record<string, string>;
  version?: number;
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  opts: RequestOptions = {},
  retried = false,
): Promise<T> {
  const { headers = {}, version } = opts;
  const res = await fetch(`${API_URL}${apiPath(path, version)}`, {
    method,
    credentials: "include",
    headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && !retried && !path.startsWith("/auth/")) {
    if (await refreshOnce()) return request<T>(method, path, body, opts, true);
  }
  if (!res.ok) {
    let code = "internal";
    let message = "Có lỗi xảy ra. Hãy thử lại.";
    let details: Record<string, unknown> | undefined;
    try {
      const j = (await res.json()) as {
        error?: { code?: string; message?: string; details?: Record<string, unknown> };
      };
      code = j.error?.code ?? code;
      message = j.error?.message ?? message;
      details = j.error?.details;
    } catch {
      // not JSON
    }
    throw new ApiError(res.status, code, message, details);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Máy khách REST gọi apps/api. Phiên là cookie httpOnly `xom_rt` (`credentials: "include"`); gặp 401 thì thử `POST /auth/refresh` một lần rồi gọi lại (các lần làm mới đồng thời dùng chung một lời gọi vì refresh token xoay vòng). */
export const api = {
  /** `POST /auth/email/start`: gửi magic link đăng nhập tới email (`humanCheckToken` tạm là `dev`). */
  startEmail: (email: string, redirectPath?: string) =>
    request<void>("POST", "/auth/email/start", {
      email,
      // TODO(HumanCheck): Turnstile widget; the API does not verify it yet
      humanCheckToken: "dev",
      ...(redirectPath ? { redirectPath } : {}),
    }),
  /** `POST /auth/email/verify`: đổi token trong magic link lấy phiên đăng nhập. */
  verifyEmail: (token: string) => request<EmailLoginResultDto>("POST", "/auth/email/verify", { token }),
  /** `POST /auth/logout`: đăng xuất. */
  logout: () => request<void>("POST", "/auth/logout"),
  /** URL để trình duyệt chuyển sang đăng nhập Google (`/auth/google/start`); `redirectPath` là nơi quay lại sau khi xong. */
  googleStartUrl: (redirectPath = "/") =>
    `${API_URL}${apiPath("/auth/google/start")}?redirectPath=${encodeURIComponent(redirectPath)}`,
  /** `GET /me`: hồ sơ người đang đăng nhập. */
  me: () => request<MeDto>("GET", "/me"),
  /** `PATCH /me`: sửa hồ sơ (tên hiển thị, handle, bio...). */
  updateMe: (patch: UpdateMeDto) => request<MeDto>("PATCH", "/me", patch),
  /** `GET /me/spaces`: các xóm tôi tham gia. */
  mySpaces: () => request<{ items: { space: SpaceDto }[] }>("GET", "/me/spaces"),
  /** `POST /spaces`: tạo xóm riêng tư từ mẫu `team_office`, kèm `Idempotency-Key` ngẫu nhiên. */
  createSpace: (name: string) =>
    request<SpaceDto>(
      "POST",
      "/spaces",
      { name, templateKey: "team_office", visibility: "private" },
      { headers: { "Idempotency-Key": crypto.randomUUID() } },
    ),
  /** `GET /spaces/:spaceId`: thông tin một xóm. */
  space: (spaceId: string) => request<SpaceDto>("GET", `/spaces/${seg(spaceId)}`),
  /** `GET /spaces/:spaceId/members`: tối đa 100 thành viên của xóm. */
  members: (spaceId: string) =>
    request<{ items: MemberDto[] }>("GET", `/spaces/${seg(spaceId)}/members?limit=100`),
  /** `POST /spaces/:spaceId/invites`: tạo lời mời vào xóm. */
  createInvite: (spaceId: string) => request<InviteDto>("POST", `/spaces/${seg(spaceId)}/invites`, {}),
  /** `GET /invites/:code`: xem trước lời mời. */
  invitePreview: (code: string) => request<InvitePreviewDto>("GET", `/invites/${encodeURIComponent(code)}`),
  /** `POST /invites/:code/accept`: chấp nhận lời mời, thành thành viên. */
  acceptInvite: (code: string) => request<MemberDto>("POST", `/invites/${encodeURIComponent(code)}/accept`),
  /** `POST /connection-tokens`: xin connection token dùng một lần để mở WebSocket tới world cho xóm `spaceId`. */
  connectionToken: (spaceId: string) =>
    request<ConnectionTokenDto>("POST", "/connection-tokens", { spaceId }),
  /** `GET /users/:handle`: hồ sơ công khai theo handle. */
  profile: (handle: string) => request<ProfileDto>("GET", `/users/${seg(handle)}`),
  /** `GET /me/settings`: cài đặt tài khoản (đã trộn mặc định). */
  settings: () => request<UserSettingsDto>("GET", "/me/settings"),
  /** `PATCH /me/settings`: sửa cài đặt tài khoản (deep merge). */
  updateSettings: (patch: UpdateUserSettingsDto) => request<UserSettingsDto>("PATCH", "/me/settings", patch),
};
