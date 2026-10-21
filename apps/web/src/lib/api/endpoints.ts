import type {
  ConnectionTokenResponse,
  EmailLoginResult,
  Invite,
  InvitePreview,
  Me,
  Member,
  MemberSettings,
  PhotoUploadRequest,
  PhotoUploadResponse,
  Profile,
  Space,
  UpdateMemberSettingsRequest,
  UpdateMeRequest,
  UpdateUserSettingsRequest,
  UserSettings,
  UserSummary,
} from "@xom/protocol";
import { apiPath } from "@xom/protocol";
import { API_URL, accessTokens, request, seg } from "#src/lib/api/client.ts";

/** Máy khách REST gọi apps/api. Mọi request gắn `Authorization: Bearer <AccessToken>` (giữ trong bộ nhớ); cookie `xom_rt` chỉ đi tới `/auth/*`. Gặp 401 thì refresh một lần (chung cho cả tab và giữa các tab) rồi gọi lại. */
export const api = {
  /** `POST /auth/email/start`: gửi magic link đăng nhập tới email (`humanCheckToken` tạm là `dev`). */
  startEmail: (email: string, redirectPath?: string) =>
    request<void>("POST", "/auth/email/start", {
      email,
      // TODO(HumanCheck): Turnstile widget; the API does not verify it yet
      humanCheckToken: "dev",
      ...(redirectPath ? { redirectPath } : {}),
    }),
  /** `POST /auth/email/verify`: đổi token trong magic link lấy phiên đăng nhập; giữ AccessToken trả về trong bộ nhớ. */
  verifyEmail: async (token: string) => {
    const out = await request<EmailLoginResult>("POST", "/auth/email/verify", { token });
    accessTokens.set(out);
    return out;
  },
  /** `POST /auth/refresh`: lấy AccessToken từ cookie (lúc tải trang); trả `AuthResult` hoặc `null` nếu chưa đăng nhập. */
  refresh: () => accessTokens.refresh(),
  /** `POST /auth/logout`: đăng xuất; quên AccessToken trong bộ nhớ dù server trả gì. */
  logout: async () => {
    try {
      await request<void>("POST", "/auth/logout");
    } finally {
      accessTokens.clear();
    }
  },
  /** URL để trình duyệt chuyển sang đăng nhập Google (`/auth/google/start`); `redirectPath` là nơi quay lại sau khi xong. */
  googleStartUrl: (redirectPath = "/") =>
    `${API_URL}${apiPath("/auth/google/start")}?redirectPath=${encodeURIComponent(redirectPath)}`,
  /** `GET /me`: hồ sơ người đang đăng nhập. */
  me: () => request<Me>("GET", "/me"),
  /** `PATCH /me`: sửa hồ sơ (tên hiển thị, handle, bio...). */
  updateMe: (patch: UpdateMeRequest) => request<Me>("PATCH", "/me", patch),
  /** `POST /me/photo-uploads`: xin URL có chữ ký để tải ảnh đại diện lên kho lưu trữ. */
  createPhotoUpload: (req: PhotoUploadRequest) =>
    request<PhotoUploadResponse>("POST", "/me/photo-uploads", req),
  /** `GET /me/spaces`: các xóm tôi tham gia kèm cài đặt trong xóm. */
  mySpaces: () => request<{ items: { space: Space; memberSettings: MemberSettings }[] }>("GET", "/me/spaces"),
  /** `GET /spaces/:spaceId/members/me/settings`: cài đặt của tôi trong xóm (MemberSettings). */
  memberSettings: (spaceId: string) =>
    request<MemberSettings>("GET", `/spaces/${seg(spaceId)}/members/me/settings`),
  /** `PATCH /spaces/:spaceId/members/me/settings`: sửa từng phần cài đặt trong xóm (tắt thông báo, ghim). */
  updateMemberSettings: (spaceId: string, patch: UpdateMemberSettingsRequest) =>
    request<MemberSettings>("PATCH", `/spaces/${seg(spaceId)}/members/me/settings`, patch),
  /** `POST /spaces`: tạo xóm riêng tư từ mẫu `team_office`, kèm `Idempotency-Key` ngẫu nhiên. */
  createSpace: (name: string) =>
    request<Space>(
      "POST",
      "/spaces",
      { name, templateKey: "team_office", visibility: "private" },
      { headers: { "Idempotency-Key": crypto.randomUUID() } },
    ),
  /** `GET /spaces/:spaceId`: thông tin một xóm. */
  space: (spaceId: string) => request<Space>("GET", `/spaces/${seg(spaceId)}`),
  /** `GET /spaces/:spaceId/members`: tối đa 100 thành viên của xóm. */
  members: (spaceId: string) =>
    request<{ items: Member[] }>("GET", `/spaces/${seg(spaceId)}/members?limit=100`),
  /** `POST /spaces/:spaceId/invites`: tạo lời mời vào xóm. */
  createInvite: (spaceId: string) => request<Invite>("POST", `/spaces/${seg(spaceId)}/invites`, {}),
  /** `GET /invites/:code`: xem trước lời mời. */
  invitePreview: (code: string) => request<InvitePreview>("GET", `/invites/${encodeURIComponent(code)}`),
  /** `POST /invites/:code/accept`: chấp nhận lời mời, thành thành viên. */
  acceptInvite: (code: string) => request<Member>("POST", `/invites/${encodeURIComponent(code)}/accept`),
  /** `POST /connection-tokens`: xin connection token dùng một lần để mở WebSocket tới world cho xóm `spaceId`. */
  connectionToken: (spaceId: string) =>
    request<ConnectionTokenResponse>("POST", "/connection-tokens", { spaceId }),
  /** `GET /users/:handle`: hồ sơ công khai theo handle. */
  profile: (handle: string) => request<Profile>("GET", `/users/${seg(handle)}`),
  /** `GET /me/settings`: cài đặt tài khoản (đã trộn mặc định). */
  settings: () => request<UserSettings>("GET", "/me/settings"),
  /** `PATCH /me/settings`: sửa cài đặt tài khoản (deep merge). */
  updateSettings: (patch: UpdateUserSettingsRequest) => request<UserSettings>("PATCH", "/me/settings", patch),
  /** `POST /follows`: theo dõi một user hoặc một xóm. */
  follow: (targetKind: "user" | "space", targetId: string) =>
    request<void>("POST", "/follows", { targetKind, targetId }),
  /** `DELETE /follows`: bỏ theo dõi một user hoặc một xóm. */
  unfollow: (targetKind: "user" | "space", targetId: string) =>
    request<void>(
      "DELETE",
      `/follows?targetKind=${encodeURIComponent(targetKind)}&targetId=${encodeURIComponent(targetId)}`,
    ),
  /** `GET /users/:userId/followers`: danh sách người theo dõi. */
  followers: (userId: string, cursor?: string) =>
    request<{ items: UserSummary[]; nextCursor: string | null }>(
      "GET",
      `/users/${seg(userId)}/followers${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),
  /** `GET /users/:userId/following`: danh sách đang theo dõi. */
  following: (userId: string, cursor?: string) =>
    request<{
      items: {
        targetKind: "user" | "space";
        targetId: string;
        name: string;
        handle: string | null;
        photoKey: string | null;
      }[];
      nextCursor: string | null;
    }>("GET", `/users/${seg(userId)}/following${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`),
};
