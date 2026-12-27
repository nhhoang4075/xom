import { z } from "zod";
import {
  BACKGROUND_BLUR_LEVELS,
  CAMERA_BACKGROUND_IMAGES,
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
  TimeZone,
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
    affiliation: z.string().min(1).max(80).nullable(),
    skills: z.array(z.string().min(1).max(24)).max(8),
    handleChangedAt: IsoDateTime.nullable(),
    look: Look,
    email: z.email().nullable(),
    userLevel: z.int().min(1),
    createdAt: IsoDateTime,
    needsOnboarding: z.boolean(),
  }),
);
export type Me = z.output<typeof Me>;

export const AuthResult = named(
  "AuthResult",
  z.object({ accessToken: z.string(), accessTokenExpiresAt: IsoDateTime, user: Me }),
  "Result of sign-in/refresh. The RefreshToken travels in the httpOnly cookie `xom_rt`, not in the body.",
);
export type AuthResult = z.output<typeof AuthResult>;

export const EmailLoginResult = named(
  "EmailLoginResult",
  AuthResult.extend({ redirectPath: z.string().nullable() }),
  "Result of signing in with a magic link, with the page to return to.",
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

export const GuestEntryRequest = named("GuestEntryRequest", z.object({ spaceId: Id }));
export type GuestEntryRequest = z.input<typeof GuestEntryRequest>;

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
  "Public key (EdDSA/Ed25519) that other services use to verify the AccessToken.",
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
    affiliation: z.string().min(1).max(80).nullable(),
    skills: z.array(z.string().min(1).max(24)).max(8),
    look: Look,
    userLevel: z.int().min(1),
    xpInLevel: z.int().nonnegative(),
    xpToNextLevel: z.int().positive().nullable(),
    streak: z.object({ current: z.int().nonnegative(), alive: z.boolean() }),
    followerCount: z.int().nonnegative(),
    followingCount: z.int().nonnegative(),
    followedByMe: z.boolean().nullable(),
    createdAt: IsoDateTime,
    sharedSpaces: z.array(
      z.object({
        spaceId: Id,
        name: z.string().min(1).max(60),
        lastVisitedAt: IsoDateTime.nullable(),
      }),
    ),
  }),
);
export type Profile = z.output<typeof Profile>;

const Affiliation = z.string().trim().min(1).max(80);
const Skill = z.string().trim().min(1).max(24);
const Skills = z
  .array(Skill)
  .max(8)
  .superRefine((skills, ctx) => {
    const seen = new Set<string>();
    skills.forEach((skill, index) => {
      const normalized = skill.toLowerCase();
      if (seen.has(normalized)) {
        ctx.addIssue({ code: "custom", path: [index], message: "Skills must not repeat." });
      }
      seen.add(normalized);
    });
  });

export const UpdateMeRequest = named(
  "UpdateMeRequest",
  z
    .object({
      handle: Handle,
      displayName: DisplayName,
      bio: z.string().max(280),
      photoKey: PhotoKey.nullable(),
      affiliation: Affiliation.nullable(),
      skills: Skills,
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

export const ListUserSpacesResponse = named(
  "ListUserSpacesResponse",
  page(
    Profile.shape.sharedSpaces.element
      .pick({ spaceId: true, name: true })
      .extend({ photoKey: PhotoKey.nullable() }),
  ),
);
export type ListUserSpacesResponse = z.output<typeof ListUserSpacesResponse>;

export const ListUserItemsResponse = named(
  "ListUserItemsResponse",
  z.object({ items: z.array(UserItem.pick({ itemKey: true })) }),
);
export type ListUserItemsResponse = z.output<typeof ListUserItemsResponse>;

export const ListOnlineFriendsResponse = named(
  "ListOnlineFriendsResponse",
  z.object({
    items: z.array(
      z.object({
        user: UserSummary,
        spaceId: Id.nullable(),
        spaceName: z.string().min(1).max(60).nullable(),
      }),
    ),
  }),
  "Friends (mutual follows) who are online and let the caller see it. `spaceId` and `spaceName` are both null when the xóm is hidden from the caller.",
);
export type ListOnlineFriendsResponse = z.output<typeof ListOnlineFriendsResponse>;

const ChannelPrefs = z.object({ in_app: z.boolean(), push: z.boolean(), email: z.boolean() });

export const USER_SETTINGS_VERSION = 1;

export const UserSettings = named(
  "UserSettings",
  z.object({
    version: z.int().positive(),
    revision: z.int().nonnegative(),
    theme: z.enum(THEMES),
    locale: z.enum(LOCALES),
    timeZone: TimeZone,
    notifications: z.record(z.enum(NOTIFICATION_KINDS), ChannelPrefs),
    privacy: z.object({
      dmFrom: z.enum(DM_AUDIENCES),
      presenceVisibleTo: z.enum(PRESENCE_AUDIENCES),
      showFocusing: z.boolean(),
    }),
    focus: z.object({
      defaultRhythm: Rhythm,
      checkViaPush: z.boolean(),
      autoJoinZoneRhythm: z.enum(["ask", "always", "never"]),
    }),
    display: z.object({ showChatBubbles: z.boolean(), showNamesAtMidZoom: z.boolean() }),
    reducedMotion: z.enum(["system", "on", "off"]),
    updatedAt: IsoDateTime,
  }),
  "Account settings (server, table user_settings). The server returns the full version with defaults merged in.",
);
export type UserSettings = z.output<typeof UserSettings>;

export const UpdateUserSettingsRequest = named(
  "UpdateUserSettingsRequest",
  z.object({
    revision: z.int().nonnegative().optional(),
    theme: z.enum(THEMES).optional(),
    locale: z.enum(LOCALES).optional(),
    timeZone: TimeZone.optional(),
    notifications: z.partialRecord(z.enum(NOTIFICATION_KINDS), ChannelPrefs.partial()).optional(),
    privacy: UserSettings.shape.privacy.partial().optional(),
    focus: UserSettings.shape.focus.partial().optional(),
    display: UserSettings.shape.display.partial().optional(),
    reducedMotion: z.enum(["system", "on", "off"]).optional(),
  }),
  "Partial PATCH (deep merge). If `revision` is present the server checks that it matches.",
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
  "My settings in one space (column space_members.settings).",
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
    backgroundBlur: z.enum(BACKGROUND_BLUR_LEVELS),
    backgroundImage: z
      .templateLiteral(["image:", z.enum(CAMERA_BACKGROUND_IMAGES)])
      .nullable()
      .default(null),
    videoSend: z.enum(VIDEO_SEND_QUALITIES),
    videoReceive: z.enum(VIDEO_RECEIVE_QUALITIES),
    screenShareMode: z.enum(SCREEN_SHARE_MODES),
    meetingVolume: z.int().min(0).max(100).default(80),
    masterVolume: z.int().min(0).max(100).default(100),
    radioVolume: z.int().min(0).max(100).default(40),
    effectsVolume: z.int().min(0).max(100).default(60),
    lastZoomLevel: z.enum(ZOOM_LEVELS),
    panels: z.object({ sidebarOpen: z.boolean(), sidebarTab: z.string().max(32).nullable() }),
  }),
  "Device settings (localStorage only, never sent to the server).",
);
export type DeviceSettings = z.infer<typeof DeviceSettings>;
export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = {
  version: 1,
  cameraDeviceId: null,
  micDeviceId: null,
  speakerDeviceId: null,
  mirrorSelf: true,
  backgroundBlur: "off",
  backgroundImage: null,
  videoSend: "auto",
  videoReceive: "auto",
  screenShareMode: "text",
  meetingVolume: 80,
  masterVolume: 100,
  radioVolume: 40,
  effectsVolume: 60,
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
    operationId: "enterAsGuest",
    method: "POST",
    path: "/auth/guest",
    tag: tagAuth,
    summary: "Enter a public xóm as a guest",
    auth: "public",
    permission: "public xóm",
    body: GuestEntryRequest,
    response: AuthResult,
    rateLimit: [{ limit: 60, window: "minute", scope: "ip" }],
    notes:
      "Creates a guest User with no email, displayName Khách, automatic handle and a guest membership. guest_expires_at is 24 hours after creation. An approval xóm returns 403 forbidden; a full xóm returns 409 quota_exceeded. Sets the RefreshToken cookie.",
  }),
  defineEndpoint({
    operationId: "startEmailLogin",
    method: "POST",
    path: "/auth/email/start",
    tag: tagAuth,
    summary: "Send a sign-in link (magic link) by email",
    auth: "public",
    permission: "anyone can call",
    body: EmailStartRequest,
    response: null,
    status: 202,
    rateLimit: [
      { limit: 5, window: "hour", scope: "email", onLimit: "continue" },
      { limit: 50, window: "hour", scope: "ip", distinctBy: "email" },
    ],
    notes:
      "Checks Turnstile (HumanCheck). Always returns 202, even when the email has no account. At least 60 seconds between requests for the same email. A missing or wrong token is human_check_failed.",
  }),
  defineEndpoint({
    operationId: "verifyEmailLogin",
    method: "POST",
    path: "/auth/email/verify",
    tag: tagAuth,
    summary: "Exchange the token in the email link for an AccessToken",
    auth: "public",
    permission: "anyone can call",
    body: EmailVerifyRequest,
    response: EmailLoginResult,
    rateLimit: [{ limit: 10, window: "minute", scope: "ip" }],
    notes: "The token is single use and lives 15 minutes (proposed). Sets the RefreshToken cookie.",
  }),
  defineEndpoint({
    operationId: "startGoogleLogin",
    method: "GET",
    path: "/auth/google/start",
    tag: tagAuth,
    summary: "Redirect to Google OAuth",
    auth: "public",
    permission: "anyone can call",
    query: z.object({ redirectPath: z.string().startsWith("/").max(200).optional() }),
    response: null,
    status: 302,
  }),
  defineEndpoint({
    operationId: "finishGoogleLogin",
    method: "GET",
    path: "/auth/google/callback",
    tag: tagAuth,
    summary: "Google calls back; sets the cookie, then redirects to the web app",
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
    summary: "Issue a new AccessToken from the RefreshToken cookie (rotating)",
    auth: "refresh",
    permission: "has a valid RefreshToken",
    response: AuthResult,
    rateLimit: [{ limit: 30, window: "minute", scope: "ip" }],
    notes:
      "The RefreshToken rotates on every use; reusing the old token within 30 seconds returns the next token again, after 30 seconds the whole chain is revoked.",
  }),
  defineEndpoint({
    operationId: "logout",
    method: "POST",
    path: "/auth/logout",
    tag: tagAuth,
    summary: "Revoke the current RefreshToken and clear the cookie",
    auth: "refresh",
    permission: "has a RefreshToken",
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "getJwks",
    method: "GET",
    path: "/.well-known/jwks.json",
    absolute: true,
    tag: tagAuth,
    summary: "EdDSA public key for verifying the AccessToken",
    auth: "public",
    permission: "anyone can call",
    response: Jwks,
    notes: "No /v1 prefix. Cached for 1 hour.",
  }),
  defineEndpoint({
    operationId: "createConnectionToken",
    method: "POST",
    path: "/connection-tokens",
    tag: tagAuth,
    summary: "Request a one-time token to open a WebSocket to world",
    auth: "user",
    permission: "member/guest of the space",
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
    summary: "My account information",
    auth: "user",
    permission: "self",
    response: Me,
  }),
  defineEndpoint({
    operationId: "updateMe",
    method: "PATCH",
    path: "/me",
    tag: tagMe,
    summary: "Edit handle, display name, bio, profile photo",
    auth: "user",
    permission: "self",
    body: UpdateMeRequest,
    response: Me,
    notes:
      "409 handle_taken if the handle is already in use. Handle changes are limited to one per 30 days after the first post-sign-up change; 429 rate_limited includes details.retryAt and retryAfterMs.",
  }),
  defineEndpoint({
    operationId: "deleteMe",
    method: "DELETE",
    path: "/me",
    tag: tagMe,
    summary: "Delete the account (14 days of waiting, then hard delete)",
    auth: "user",
    permission: "self",
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "updateMyLook",
    method: "PUT",
    path: "/me/look",
    tag: tagMe,
    summary: "Change the look",
    auth: "user",
    permission: "self; a wearable item must be in user_items or be free",
    body: UpdateLookRequest,
    response: Me,
    notes: "Publishes look.changed → world sends avatar:look_changed.",
  }),
  defineEndpoint({
    operationId: "createPhotoUpload",
    method: "POST",
    path: "/me/photo-uploads",
    tag: tagMe,
    summary: "Request a URL to upload the profile photo to R2",
    auth: "user",
    permission: "self",
    body: PhotoUploadRequest,
    response: PhotoUploadResponse,
    status: 201,
    notes: "After the PUT finishes, call PATCH /me with photoKey.",
  }),
  defineEndpoint({
    operationId: "createPostPhotoUpload",
    method: "POST",
    path: "/me/post-photo-uploads",
    tag: tagMe,
    summary: "Request a URL to upload a post photo",
    auth: "user",
    permission: "self",
    body: PhotoUploadRequest,
    response: PhotoUploadResponse,
    status: 201,
    notes:
      "The URL lasts five minutes. After the PUT finishes, send photoKey in photoKeys of POST or PATCH /posts.",
  }),
  defineEndpoint({
    operationId: "getPhoto",
    method: "GET",
    path: "/photos/*key",
    tag: tagUsers,
    summary: "Redirect to a profile, space or post photo",
    auth: "optional",
    permission:
      "anyone for profile and space photos; a post photo follows the audience of the post that holds it, and only its uploader before that",
    params: z.object({ key: z.string() }),
    response: null,
    status: 302,
    notes:
      "Accepts exact user profile, space and post photo keys and returns a 1-hour signed URL. Profile and space photos use Cache-Control: public, max-age=1800 with no database read. Post photos use Cache-Control: private, max-age=1800 and answer 404 when the viewer may not read them.",
  }),
  defineEndpoint({
    operationId: "getMySettings",
    method: "GET",
    path: "/me/settings",
    tag: tagMe,
    summary: "Account settings (defaults merged in)",
    auth: "user",
    permission: "self",
    response: UserSettings,
  }),
  defineEndpoint({
    operationId: "updateMySettings",
    method: "PATCH",
    path: "/me/settings",
    tag: tagMe,
    summary: "Update part of the account settings",
    auth: "user",
    permission: "self",
    body: UpdateUserSettingsRequest,
    response: UserSettings,
    notes:
      "Deep merge. Mismatched revision → 409 conflict with the current version in details. Publishes privacy.changed when privacy.showFocusing is sent; world updates the live presence activity.",
  }),
  defineEndpoint({
    operationId: "listMyItems",
    method: "GET",
    path: "/me/items",
    tag: tagMe,
    summary: "My items (owned wearables)",
    auth: "user",
    permission: "self",
    response: z.object({ items: z.array(UserItem) }),
  }),
  defineEndpoint({
    operationId: "listOnlineFriends",
    method: "GET",
    path: "/me/friends/online",
    tag: tagMe,
    summary: "Friends who are online now",
    auth: "user",
    permission: "signed in",
    response: ListOnlineFriendsResponse,
  }),

  defineEndpoint({
    operationId: "getProfile",
    method: "GET",
    path: "/users/:handle",
    tag: tagUsers,
    summary: "Public profile by handle",
    auth: "optional",
    permission: "anyone can view",
    params: z.object({ handle: Handle }),
    response: Profile,
  }),
  defineEndpoint({
    operationId: "listFollowers",
    method: "GET",
    path: "/users/:userId/followers",
    tag: tagUsers,
    summary: "Followers of a user",
    auth: "optional",
    permission: "anyone can view",
    params: z.object({ userId: Id }),
    query: CursorQuery,
    response: page(UserSummary),
  }),
  defineEndpoint({
    operationId: "listFollowing",
    method: "GET",
    path: "/users/:userId/following",
    tag: tagUsers,
    summary: "Which users/spaces a user follows",
    auth: "optional",
    permission: "anyone can view",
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
    operationId: "listUserSpaces",
    method: "GET",
    path: "/users/:userId/spaces",
    tag: tagUsers,
    summary: "Public spaces where the user is a member",
    auth: "optional",
    permission: "anyone can view",
    params: z.object({ userId: Id }),
    query: CursorQuery,
    response: ListUserSpacesResponse,
  }),
  defineEndpoint({
    operationId: "listUserItems",
    method: "GET",
    path: "/users/:userId/items",
    tag: tagUsers,
    summary: "Wearables owned by the user",
    auth: "optional",
    permission: "anyone can view",
    params: z.object({ userId: Id }),
    response: ListUserItemsResponse,
  }),
  defineEndpoint({
    operationId: "follow",
    method: "POST",
    path: "/follows",
    tag: tagUsers,
    summary: "Follow a user or space",
    auth: "user",
    permission: "signed in; the space must be public/unlisted, or the caller is a member",
    body: FollowRequest,
    response: null,
    status: 204,
    notes: "Calling again when already following still returns 204.",
  }),
  defineEndpoint({
    operationId: "unfollow",
    method: "DELETE",
    path: "/follows",
    tag: tagUsers,
    summary: "Unfollow",
    auth: "user",
    permission: "signed in",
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
    summary: "Simulate file storage uploads through a presigned URL (dev/test)",
    auth: "public",
    permission: "checks the HMAC signature on the URL",
    response: null,
    status: 200,
  }),
  defineEndpoint({
    operationId: "devGetObject",
    method: "GET",
    path: "/dev/objects/*",
    absolute: true,
    tag: tagUsers,
    summary: "Simulate serving files from disk storage (dev/test)",
    auth: "public",
    permission: "anyone for profile photos; space files need a valid, unexpired GET signature",
    response: null,
  }),
];
