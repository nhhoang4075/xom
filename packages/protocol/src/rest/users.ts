/** Xác thực, tôi (me), hồ sơ, diện mạo, cài đặt, theo dõi. */
import { z } from "zod";
import {
  CursorQuery,
  DisplayName,
  Handle,
  Id,
  IsoDateTime,
  Look,
  named,
  PhotoKey,
  page,
  Rhythm,
  StaticKey,
  Url,
  UserSummary,
} from "../common.ts";
import {
  DM_AUDIENCES,
  FOLLOW_TARGETS,
  LOCALES,
  NOTIFICATION_KINDS,
  PRESENCE_AUDIENCES,
  SCREEN_SHARE_MODES,
  THEMES,
  VIDEO_RECEIVE_QUALITIES,
  VIDEO_SEND_QUALITIES,
  ZOOM_LEVELS,
} from "../enums.ts";
import { defineEndpoint } from "./define.ts";

// ---------- DTO ----------

export const Me = named(
  "Me",
  z.object({
    userId: Id,
    handle: Handle,
    displayName: DisplayName,
    photoKey: PhotoKey.nullable(),
    bio: z.string().max(280),
    look: Look,
    email: z.email(),
    userLevel: z.int().min(1),
    createdAt: IsoDateTime,
    /** true khi chưa chọn handle/diện mạo lần đầu. */
    needsOnboarding: z.boolean(),
  }),
);

export const AuthResult = named(
  "AuthResult",
  z.object({ accessToken: z.string(), accessTokenExpiresAt: IsoDateTime, user: Me }),
  "Kết quả đăng nhập/làm mới. RefreshToken đi trong cookie httpOnly `xom_rt`, không nằm trong body.",
);

export const EmailStartRequest = named(
  "EmailStartRequest",
  z.object({
    email: z.email(),
    humanCheckToken: z.string().min(1),
    redirectPath: z.string().startsWith("/").max(200).optional(),
  }),
);
export const EmailVerifyRequest = named(
  "EmailVerifyRequest",
  z.object({ token: z.string().min(16).max(512) }),
);

export const Jwks = named(
  "Jwks",
  z.object({
    keys: z.array(
      z.object({
        kty: z.literal("OKP"),
        crv: z.literal("Ed25519"),
        x: z.string(),
        kid: z.string(),
        alg: z.literal("EdDSA"),
        use: z.literal("sig"),
      }),
    ),
  }),
  "Public key (EdDSA/Ed25519) để service khác kiểm tra AccessToken.",
);

export const ConnectionTokenRequest = named("ConnectionTokenRequest", z.object({ spaceId: Id }));
export const ConnectionTokenResponse = named(
  "ConnectionTokenResponse",
  z.object({
    /** Dùng một lần, sống 30 giây (đề xuất). Gửi qua query `?token=` khi mở WebSocket. */
    connectionToken: z.string(),
    gatewayUrl: Url,
    expiresAt: IsoDateTime,
  }),
);

export const Profile = named(
  "Profile",
  z.object({
    ...UserSummary.shape,
    bio: z.string().max(280),
    look: Look,
    userLevel: z.int().min(1),
    followerCount: z.int().nonnegative(),
    followingCount: z.int().nonnegative(),
    /** Người xem có đang theo dõi không (null nếu chưa đăng nhập). */
    followedByMe: z.boolean().nullable(),
    createdAt: IsoDateTime,
  }),
);

export const UpdateMeRequest = named(
  "UpdateMeRequest",
  z
    .object({
      handle: Handle,
      displayName: DisplayName,
      bio: z.string().max(280),
      photoKey: PhotoKey.nullable(),
    })
    .partial(),
);
export const UpdateLookRequest = named("UpdateLookRequest", z.object({ look: Look }));

export const PhotoUploadRequest = named(
  "PhotoUploadRequest",
  z.object({
    contentType: z.enum(["image/png", "image/jpeg", "image/webp"]),
    sizeBytes: z
      .int()
      .positive()
      .max(2 * 1024 * 1024),
  }),
);
export const UploadTicket = named(
  "UploadTicket",
  z.object({
    uploadUrl: Url,
    /** Header phải gửi kèm khi PUT lên R2. */
    uploadHeaders: z.record(z.string(), z.string()),
    expiresAt: IsoDateTime,
  }),
);
export const PhotoUploadResponse = named(
  "PhotoUploadResponse",
  z.object({ ...UploadTicket.shape, photoKey: PhotoKey }),
);

export const UserItem = named(
  "UserItem",
  z.object({ userItemId: Id, itemKey: StaticKey, acquiredAt: IsoDateTime }),
);

// ---------- cài đặt ----------

/** Bật/tắt theo kênh; khoá = NOTIFICATION_CHANNELS. */
const ChannelPrefs = z.object({ in_app: z.boolean(), push: z.boolean(), email: z.boolean() });

export const USER_SETTINGS_VERSION = 1;

export const UserSettings = named(
  "UserSettings",
  z.object({
    /** Phiên bản schema cài đặt. Trường mới luôn có mặc định nên dữ liệu cũ vẫn đọc được. */
    version: z.int().positive(),
    /** Tăng mỗi lần lưu; gửi lại trong PATCH để chống ghi đè (409 nếu lệch). */
    revision: z.int().nonnegative(),
    theme: z.enum(THEMES),
    locale: z.enum(LOCALES),
    /** Múi giờ IANA, mặc định Asia/Ho_Chi_Minh. */
    timeZone: z.string().min(1).max(64),
    notifications: z.record(z.enum(NOTIFICATION_KINDS), ChannelPrefs),
    privacy: z.object({
      dmFrom: z.enum(DM_AUDIENCES),
      presenceVisibleTo: z.enum(PRESENCE_AUDIENCES),
      showFocusing: z.boolean(),
    }),
    focus: z.object({
      defaultRhythm: Rhythm,
      /** Cho phép trả lời hỏi thăm từ thông báo đẩy. */
      checkViaPush: z.boolean(),
      /** Tự mở mic giờ nghỉ của nhịp chung. */
      unmuteOnBreak: z.boolean(),
    }),
    display: z.object({ showChatBubbles: z.boolean(), showNamesAtMidZoom: z.boolean() }),
    reducedMotion: z.enum(["system", "on", "off"]),
    updatedAt: IsoDateTime,
  }),
  "Cài đặt tài khoản (server, bảng user_settings). Server trả bản đầy đủ đã trộn mặc định.",
);

export const UpdateUserSettingsRequest = named(
  "UpdateUserSettingsRequest",
  z.object({
    revision: z.int().nonnegative().optional(),
    theme: z.enum(THEMES).optional(),
    locale: z.enum(LOCALES).optional(),
    timeZone: z.string().min(1).max(64).optional(),
    notifications: z.partialRecord(z.enum(NOTIFICATION_KINDS), ChannelPrefs.partial()).optional(),
    privacy: UserSettings.shape.privacy.partial().optional(),
    focus: UserSettings.shape.focus.partial().optional(),
    display: UserSettings.shape.display.partial().optional(),
    reducedMotion: z.enum(["system", "on", "off"]).optional(),
  }),
  "PATCH từng phần (deep merge). Có `revision` thì server kiểm tra trùng khớp.",
);

export const MemberSettings = named(
  "MemberSettings",
  z.object({
    version: z.int().positive(),
    revision: z.int().nonnegative(),
    /** Tắt mọi thông báo của xóm này. */
    muteSpace: z.boolean(),
    /** Tắt thông báo chat kênh space. */
    muteSpaceChat: z.boolean(),
    /** Ghim xóm lên đầu danh sách. */
    pinned: z.boolean(),
    updatedAt: IsoDateTime,
  }),
  "Cài đặt của tôi trong một xóm (cột space_members.settings).",
);
export const UpdateMemberSettingsRequest = named(
  "UpdateMemberSettingsRequest",
  z.object({
    revision: z.int().nonnegative().optional(),
    muteSpace: z.boolean().optional(),
    muteSpaceChat: z.boolean().optional(),
    pinned: z.boolean().optional(),
  }),
);

/**
 * Cài đặt thiết bị: CHỈ lưu ở localStorage (khoá `DEVICE_SETTINGS_STORAGE_KEY`), không có API.
 * apps/web đọc bằng `DeviceSettings.catch(DEFAULT_DEVICE_SETTINGS).parse(...)`.
 */
export const DEVICE_SETTINGS_STORAGE_KEY = "xom:device-settings";
export const DeviceSettings = named(
  "DeviceSettings",
  z.object({
    version: z.literal(1),
    cameraDeviceId: z.string().nullable(),
    micDeviceId: z.string().nullable(),
    speakerDeviceId: z.string().nullable(),
    mirrorSelf: z.boolean(),
    backgroundBlur: z.enum(["off", "light", "strong"]),
    videoSend: z.enum(VIDEO_SEND_QUALITIES),
    videoReceive: z.enum(VIDEO_RECEIVE_QUALITIES),
    screenShareMode: z.enum(SCREEN_SHARE_MODES),
    /** 0–100. */
    volume: z.int().min(0).max(100),
    lastZoomLevel: z.enum(ZOOM_LEVELS),
    panels: z.object({ sidebarOpen: z.boolean(), sidebarTab: z.string().max(32).nullable() }),
  }),
  "Cài đặt thiết bị (chỉ localStorage, không gửi lên server).",
);
export type DeviceSettings = z.infer<typeof DeviceSettings>;
export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = {
  version: 1,
  cameraDeviceId: null,
  micDeviceId: null,
  speakerDeviceId: null,
  mirrorSelf: true,
  backgroundBlur: "off",
  videoSend: "auto",
  videoReceive: "auto",
  screenShareMode: "text",
  volume: 80,
  lastZoomLevel: "near",
  panels: { sidebarOpen: true, sidebarTab: null },
};

export const FollowRequest = named(
  "FollowRequest",
  z.object({ targetKind: z.enum(FOLLOW_TARGETS), targetId: Id }),
);
export const FollowTargetQuery = FollowRequest;

// ---------- endpoint ----------

const tagAuth = "auth";
defineEndpoint({
  operationId: "startEmailLogin",
  method: "POST",
  path: "/auth/email/start",
  tag: tagAuth,
  summary: "Gửi link đăng nhập (magic link) qua email",
  auth: "public",
  permission: "ai cũng gọi được",
  body: EmailStartRequest,
  response: null,
  status: 202,
  rateLimit: "5/giờ/email, 20/giờ/IP (đề xuất)",
  notes: "Kiểm tra Turnstile (HumanCheck). Luôn trả 202 kể cả email chưa có tài khoản.",
});
defineEndpoint({
  operationId: "verifyEmailLogin",
  method: "POST",
  path: "/auth/email/verify",
  tag: tagAuth,
  summary: "Đổi token trong link email lấy AccessToken",
  auth: "public",
  permission: "ai cũng gọi được",
  body: EmailVerifyRequest,
  response: AuthResult,
  rateLimit: "10/phút/IP",
  notes: "Token dùng một lần, sống 15 phút (đề xuất). Đặt cookie RefreshToken.",
});
defineEndpoint({
  operationId: "startGoogleLogin",
  method: "GET",
  path: "/auth/google/start",
  tag: tagAuth,
  summary: "Chuyển hướng sang Google OAuth",
  auth: "public",
  permission: "ai cũng gọi được",
  query: z.object({ redirectPath: z.string().startsWith("/").max(200).optional() }),
  response: null,
  status: 302,
});
defineEndpoint({
  operationId: "finishGoogleLogin",
  method: "GET",
  path: "/auth/google/callback",
  tag: tagAuth,
  summary: "Google gọi lại; đặt cookie rồi chuyển về web",
  auth: "public",
  permission: "Google",
  query: z.object({ code: z.string(), state: z.string() }),
  response: null,
  status: 302,
});
defineEndpoint({
  operationId: "refreshToken",
  method: "POST",
  path: "/auth/refresh",
  tag: tagAuth,
  summary: "Cấp AccessToken mới từ cookie RefreshToken (xoay vòng)",
  auth: "refresh",
  permission: "có RefreshToken hợp lệ",
  response: AuthResult,
  rateLimit: "30/phút/IP",
  notes: "RefreshToken xoay vòng mỗi lần; dùng lại token cũ thì thu hồi cả chuỗi.",
});
defineEndpoint({
  operationId: "logout",
  method: "POST",
  path: "/auth/logout",
  tag: tagAuth,
  summary: "Thu hồi RefreshToken hiện tại, xoá cookie",
  auth: "refresh",
  permission: "có RefreshToken",
  response: null,
  status: 204,
});
defineEndpoint({
  operationId: "getJwks",
  method: "GET",
  path: "/.well-known/jwks.json",
  absolute: true,
  tag: tagAuth,
  summary: "Public key EdDSA kiểm tra AccessToken",
  auth: "public",
  permission: "ai cũng gọi được",
  response: Jwks,
  notes: "Không có tiền tố /v1. Cache 1 giờ.",
});
defineEndpoint({
  operationId: "createConnectionToken",
  method: "POST",
  path: "/connection-tokens",
  tag: tagAuth,
  summary: "Xin token một lần để mở WebSocket tới gateway",
  auth: "user",
  permission: "member/guest của space",
  body: ConnectionTokenRequest,
  response: ConnectionTokenResponse,
  status: 201,
  rateLimit: "20/phút/user",
});

const tagMe = "me";
defineEndpoint({
  operationId: "getMe",
  method: "GET",
  path: "/me",
  tag: tagMe,
  summary: "Thông tin tài khoản của tôi",
  auth: "user",
  permission: "chính mình",
  response: Me,
});
defineEndpoint({
  operationId: "updateMe",
  method: "PATCH",
  path: "/me",
  tag: tagMe,
  summary: "Sửa handle, tên hiển thị, bio, ảnh đại diện",
  auth: "user",
  permission: "chính mình",
  body: UpdateMeRequest,
  response: Me,
  notes: "409 handle_taken nếu trùng handle.",
});
defineEndpoint({
  operationId: "deleteMe",
  method: "DELETE",
  path: "/me",
  tag: tagMe,
  summary: "Xoá tài khoản (xoá mềm 30 ngày, đề xuất)",
  auth: "user",
  permission: "chính mình",
  response: null,
  status: 204,
});
defineEndpoint({
  operationId: "updateMyLook",
  method: "PUT",
  path: "/me/look",
  tag: tagMe,
  summary: "Đổi diện mạo",
  auth: "user",
  permission: "chính mình; món wearable phải có trong user_items hoặc miễn phí",
  body: UpdateLookRequest,
  response: Me,
  notes: "Phát look.changed → gateway gửi avatar:look_changed.",
});
defineEndpoint({
  operationId: "createPhotoUpload",
  method: "POST",
  path: "/me/photo-uploads",
  tag: tagMe,
  summary: "Xin URL tải ảnh đại diện lên R2",
  auth: "user",
  permission: "chính mình",
  body: PhotoUploadRequest,
  response: PhotoUploadResponse,
  status: 201,
  notes: "Sau khi PUT xong, gọi PATCH /me với photoKey.",
});
defineEndpoint({
  operationId: "getMySettings",
  method: "GET",
  path: "/me/settings",
  tag: tagMe,
  summary: "Cài đặt tài khoản (đã trộn mặc định)",
  auth: "user",
  permission: "chính mình",
  response: UserSettings,
});
defineEndpoint({
  operationId: "updateMySettings",
  method: "PATCH",
  path: "/me/settings",
  tag: tagMe,
  summary: "Sửa một phần cài đặt tài khoản",
  auth: "user",
  permission: "chính mình",
  body: UpdateUserSettingsRequest,
  response: UserSettings,
  notes: "Deep merge. revision lệch → 409 conflict kèm bản hiện tại trong details.",
});
defineEndpoint({
  operationId: "listMyItems",
  method: "GET",
  path: "/me/items",
  tag: tagMe,
  summary: "Đồ của tôi (wearable đã sở hữu)",
  auth: "user",
  permission: "chính mình",
  response: z.object({ items: z.array(UserItem) }),
});

const tagUsers = "users";
defineEndpoint({
  operationId: "getProfile",
  method: "GET",
  path: "/users/:handle",
  tag: tagUsers,
  summary: "Hồ sơ công khai theo handle",
  auth: "optional",
  permission: "ai cũng xem được",
  params: z.object({ handle: Handle }),
  response: Profile,
});
defineEndpoint({
  operationId: "listFollowers",
  method: "GET",
  path: "/users/:userId/followers",
  tag: tagUsers,
  summary: "Người theo dõi user",
  auth: "optional",
  permission: "ai cũng xem được",
  params: z.object({ userId: Id }),
  query: CursorQuery,
  response: page(UserSummary),
});
defineEndpoint({
  operationId: "listFollowing",
  method: "GET",
  path: "/users/:userId/following",
  tag: tagUsers,
  summary: "User đang theo dõi ai/space nào",
  auth: "optional",
  permission: "ai cũng xem được",
  params: z.object({ userId: Id }),
  query: CursorQuery,
  response: page(
    z.object({
      targetKind: z.enum(FOLLOW_TARGETS),
      targetId: Id,
      name: z.string(),
      photoKey: PhotoKey.nullable(),
    }),
  ),
});
defineEndpoint({
  operationId: "follow",
  method: "POST",
  path: "/follows",
  tag: tagUsers,
  summary: "Theo dõi user hoặc space",
  auth: "user",
  permission: "đã đăng nhập; space phải public/unlisted hoặc là thành viên",
  body: FollowRequest,
  response: null,
  status: 204,
  notes: "Gọi lại khi đã theo dõi: vẫn 204.",
});
defineEndpoint({
  operationId: "unfollow",
  method: "DELETE",
  path: "/follows",
  tag: tagUsers,
  summary: "Bỏ theo dõi",
  auth: "user",
  permission: "đã đăng nhập",
  query: FollowTargetQuery,
  response: null,
  status: 204,
});
