import { z } from "zod";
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
} from "#src/enums.ts";
import {
  CursorQuery,
  DisplayName,
  Handle,
  Id,
  IsoDateTime,
  Look,
  PhotoKey,
  page,
  Rhythm,
  StaticKey,
  Url,
  UserSummary,
} from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { defineEndpoint } from "./define.ts";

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
    needsOnboarding: z.boolean(),
  }),
);
export type Me = z.output<typeof Me>;

export const AuthResult = named(
  "AuthResult",
  z.object({ accessToken: z.string(), accessTokenExpiresAt: IsoDateTime, user: Me }),
  "Kết quả đăng nhập/làm mới. RefreshToken đi trong cookie httpOnly `xom_rt`, không nằm trong body.",
);
export type AuthResult = z.output<typeof AuthResult>;

export const EmailLoginResult = named(
  "EmailLoginResult",
  AuthResult.extend({ redirectPath: z.string().nullable() }),
  "Kết quả đăng nhập bằng magic link, kèm trang cần quay về.",
);
export type EmailLoginResult = z.output<typeof EmailLoginResult>;

export const EmailStartRequest = named(
  "EmailStartRequest",
  z.object({
    email: z.email(),
    humanCheckToken: z.string().min(1),
    redirectPath: z.string().startsWith("/").max(200).optional(),
  }),
);
export type EmailStartRequest = z.input<typeof EmailStartRequest>;
export const EmailVerifyRequest = named(
  "EmailVerifyRequest",
  z.object({ token: z.string().min(16).max(512) }),
);
export type EmailVerifyRequest = z.input<typeof EmailVerifyRequest>;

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
export type Jwks = z.output<typeof Jwks>;

export const ConnectionTokenRequest = named("ConnectionTokenRequest", z.object({ spaceId: Id }));
export type ConnectionTokenRequest = z.input<typeof ConnectionTokenRequest>;
export const ConnectionTokenResponse = named(
  "ConnectionTokenResponse",
  z.object({
    connectionToken: z.string(),
    worldUrl: Url,
    expiresAt: IsoDateTime,
  }),
);
export type ConnectionTokenResponse = z.output<typeof ConnectionTokenResponse>;

export const Profile = named(
  "Profile",
  z.object({
    ...UserSummary.shape,
    bio: z.string().max(280),
    look: Look,
    userLevel: z.int().min(1),
    followerCount: z.int().nonnegative(),
    followingCount: z.int().nonnegative(),
    followedByMe: z.boolean().nullable(),
    createdAt: IsoDateTime,
  }),
);
export type Profile = z.output<typeof Profile>;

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
export type UpdateMeRequest = z.input<typeof UpdateMeRequest>;
export const UpdateLookRequest = named("UpdateLookRequest", z.object({ look: Look }));
export type UpdateLookRequest = z.input<typeof UpdateLookRequest>;

export const PhotoUploadRequest = named(
  "PhotoUploadRequest",
  z.object({
    contentType: z.enum(["image/webp", "image/jpeg"]),
    sizeBytes: z
      .int()
      .positive()
      .max(2 * 1024 * 1024),
  }),
);
export type PhotoUploadRequest = z.input<typeof PhotoUploadRequest>;
export const UploadTicket = named(
  "UploadTicket",
  z.object({
    uploadUrl: Url,
    uploadHeaders: z.record(z.string(), z.string()),
    expiresAt: IsoDateTime,
  }),
);
export type UploadTicket = z.output<typeof UploadTicket>;
export const PhotoUploadResponse = named(
  "PhotoUploadResponse",
  z.object({ ...UploadTicket.shape, photoKey: PhotoKey }),
);
export type PhotoUploadResponse = z.output<typeof PhotoUploadResponse>;

export const UserItem = named(
  "UserItem",
  z.object({ userItemId: Id, itemKey: StaticKey, acquiredAt: IsoDateTime }),
);
export type UserItem = z.output<typeof UserItem>;

const ChannelPrefs = z.object({ in_app: z.boolean(), push: z.boolean(), email: z.boolean() });

export const USER_SETTINGS_VERSION = 1;

export const UserSettings = named(
  "UserSettings",
  z.object({
    version: z.int().positive(),
    revision: z.int().nonnegative(),
    theme: z.enum(THEMES),
    locale: z.enum(LOCALES),
    timeZone: z.string().min(1).max(64),
    notifications: z.record(z.enum(NOTIFICATION_KINDS), ChannelPrefs),
    privacy: z.object({
      dmFrom: z.enum(DM_AUDIENCES),
      presenceVisibleTo: z.enum(PRESENCE_AUDIENCES),
      showFocusing: z.boolean(),
    }),
    focus: z.object({
      defaultRhythm: Rhythm,
      checkViaPush: z.boolean(),
      unmuteOnBreak: z.boolean(),
    }),
    display: z.object({ showChatBubbles: z.boolean(), showNamesAtMidZoom: z.boolean() }),
    reducedMotion: z.enum(["system", "on", "off"]),
    updatedAt: IsoDateTime,
  }),
  "Cài đặt tài khoản (server, bảng user_settings). Server trả bản đầy đủ đã trộn mặc định.",
);
export type UserSettings = z.output<typeof UserSettings>;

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
export type UpdateUserSettingsRequest = z.input<typeof UpdateUserSettingsRequest>;

export const MemberSettings = named(
  "MemberSettings",
  z.object({
    version: z.int().positive(),
    revision: z.int().nonnegative(),
    muteSpace: z.boolean(),
    muteSpaceChat: z.boolean(),
    pinned: z.boolean(),
    updatedAt: IsoDateTime,
  }),
  "Cài đặt của tôi trong một xóm (cột space_members.settings).",
);
export type MemberSettings = z.output<typeof MemberSettings>;
export const UpdateMemberSettingsRequest = named(
  "UpdateMemberSettingsRequest",
  z.object({
    revision: z.int().nonnegative().optional(),
    muteSpace: z.boolean().optional(),
    muteSpaceChat: z.boolean().optional(),
    pinned: z.boolean().optional(),
  }),
);
export type UpdateMemberSettingsRequest = z.input<typeof UpdateMemberSettingsRequest>;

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
export type FollowRequest = z.input<typeof FollowRequest>;
export const FollowTargetQuery = FollowRequest;

const tagAuth = "auth";
const tagMe = "me";
const tagUsers = "users";
export const usersEndpoints = [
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
    rateLimit: [
      { limit: 5, window: "hour", scope: "email" },
      { limit: 20, window: "hour", scope: "ip" },
    ],
    notes:
      "Kiểm tra Turnstile (HumanCheck). Luôn trả 202 kể cả email chưa có tài khoản. Cùng một email cách nhau ít nhất 60 giây (chưa làm).",
  }),
  defineEndpoint({
    operationId: "verifyEmailLogin",
    method: "POST",
    path: "/auth/email/verify",
    tag: tagAuth,
    summary: "Đổi token trong link email lấy AccessToken",
    auth: "public",
    permission: "ai cũng gọi được",
    body: EmailVerifyRequest,
    response: EmailLoginResult,
    rateLimit: [{ limit: 10, window: "minute", scope: "ip" }],
    notes: "Token dùng một lần, sống 15 phút (đề xuất). Đặt cookie RefreshToken.",
  }),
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
  }),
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
  }),
  defineEndpoint({
    operationId: "refreshToken",
    method: "POST",
    path: "/auth/refresh",
    tag: tagAuth,
    summary: "Cấp AccessToken mới từ cookie RefreshToken (xoay vòng)",
    auth: "refresh",
    permission: "có RefreshToken hợp lệ",
    response: AuthResult,
    rateLimit: [{ limit: 30, window: "minute", scope: "ip" }],
    notes:
      "RefreshToken xoay vòng mỗi lần; dùng lại token cũ trong 30 giây thì trả lại token kế tiếp, quá 30 giây thì thu hồi cả chuỗi.",
  }),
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
  }),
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
  }),
  defineEndpoint({
    operationId: "createConnectionToken",
    method: "POST",
    path: "/connection-tokens",
    tag: tagAuth,
    summary: "Xin token một lần để mở WebSocket tới world",
    auth: "user",
    permission: "member/guest của space",
    body: ConnectionTokenRequest,
    response: ConnectionTokenResponse,
    status: 201,
    rateLimit: [{ limit: 20, window: "minute", scope: "user" }],
  }),

  defineEndpoint({
    operationId: "getMe",
    method: "GET",
    path: "/me",
    tag: tagMe,
    summary: "Thông tin tài khoản của tôi",
    auth: "user",
    permission: "chính mình",
    response: Me,
  }),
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
  }),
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
  }),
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
    notes: "Phát look.changed → world gửi avatar:look_changed.",
  }),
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
  }),
  defineEndpoint({
    operationId: "getMySettings",
    method: "GET",
    path: "/me/settings",
    tag: tagMe,
    summary: "Cài đặt tài khoản (đã trộn mặc định)",
    auth: "user",
    permission: "chính mình",
    response: UserSettings,
  }),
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
  }),
  defineEndpoint({
    operationId: "listMyItems",
    method: "GET",
    path: "/me/items",
    tag: tagMe,
    summary: "Đồ của tôi (wearable đã sở hữu)",
    auth: "user",
    permission: "chính mình",
    response: z.object({ items: z.array(UserItem) }),
  }),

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
  }),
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
  }),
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
        handle: Handle.nullable(),
        photoKey: PhotoKey.nullable(),
      }),
    ),
  }),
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
  }),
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
  }),
  defineEndpoint({
    operationId: "devPutObject",
    method: "PUT",
    path: "/dev/objects/*",
    absolute: true,
    tag: tagUsers,
    summary: "Giả lập kho tải file lên qua presigned URL (dev/test)",
    auth: "public",
    permission: "kiểm tra chữ ký HMAC trên URL",
    response: null,
    status: 200,
  }),
  defineEndpoint({
    operationId: "devGetObject",
    method: "GET",
    path: "/dev/objects/*",
    absolute: true,
    tag: tagUsers,
    summary: "Giả lập phục vụ file tĩnh từ kho đĩa (dev/test)",
    auth: "public",
    permission: "ai cũng gọi được",
    response: null,
  }),
];
