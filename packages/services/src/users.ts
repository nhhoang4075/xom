import { DEFAULT_LOOK } from "@xom/core/catalog/wearables";
import { schema } from "@xom/db";
import { type Look, NOTIFICATION_KINDS, USER_SETTINGS_VERSION, type UserSummary } from "@xom/protocol";
import { and, count, eq } from "drizzle-orm";
import type { Deps } from "./deps.ts";
import type { Me, Profile, UpdateMeRequest, UpdateUserSettingsRequest, UserSettings } from "./dto.ts";
import { AppError, conflict, isUniqueViolation, notFound } from "./errors.ts";

type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

const { users, follows, userSettings } = schema;
/** Một dòng bảng `users` đọc từ DB. */
export type UserRow = typeof users.$inferSelect;

const defaultLook: Look = {
  body: DEFAULT_LOOK.body.itemKey,
  skin: DEFAULT_LOOK.skin.itemKey,
  eyes: DEFAULT_LOOK.eyes.itemKey,
  hair: DEFAULT_LOOK.hair.itemKey,
  top: DEFAULT_LOOK.top.itemKey,
  bottom: DEFAULT_LOOK.bottom.itemKey,
  shoes: DEFAULT_LOOK.shoes.itemKey,
  accessory: null,
};

/**
 * Đúng nếu `key` là ảnh đại diện nằm dưới tiền tố của chính `userId`, dạng `users/{userId}/photo/{uuidv7}.webp`.
 * Chặn IDOR: không cho gắn ảnh của người khác làm `photoKey` (spec/06 §R2).
 */
export function isOwnPhotoKey(userId: string, key: string): boolean {
  return (
    key.startsWith(`users/${userId}/photo/`) && /^users\/[0-9a-f-]{36}\/photo\/[0-9a-f-]{36}\.webp$/.test(key)
  );
}

/**
 * Đổi dòng `users` thành DTO `Me`. Diện mạo thiếu lớp nào thì lấy mặc định; `needsOnboarding` là true khi người dùng chưa lưu diện mạo nào.
 */
export function toMe(u: UserRow): Me {
  const stored = u.look ?? {};
  return {
    userId: u.id,
    handle: u.handle,
    displayName: u.displayName,
    photoKey: u.photoKey,
    bio: u.bio ?? "",
    look: { ...defaultLook, ...(stored as Partial<Look>) },
    email: u.email ?? "",
    userLevel: 1,
    createdAt: u.createdAt.toISOString(),
    needsOnboarding: Object.keys(stored).length === 0,
  };
}

/**
 * Đổi dòng `users` thành hồ sơ tóm tắt công khai (`userId`, `handle`, `displayName`, `photoKey`), không lộ email.
 */
export function toUserSummary(u: Pick<UserRow, "id" | "handle" | "displayName" | "photoKey">): UserSummary {
  return { userId: u.id, handle: u.handle, displayName: u.displayName, photoKey: u.photoKey };
}

/** Lấy user theo id; trả `null` nếu không có hoặc tài khoản đã bị xoá (`deletedAt`). */
export async function getUserById(deps: Pick<Deps, "db">, userId: string): Promise<UserRow | null> {
  const [u] = await deps.db.select().from(users).where(eq(users.id, userId)).limit(1);
  return u && !u.deletedAt ? u : null;
}

/** Lấy hồ sơ của chính người dùng. Ném `not_found` nếu tài khoản không còn. */
export async function getMe(deps: Pick<Deps, "db">, userId: string): Promise<Me> {
  const u = await getUserById(deps, userId);
  if (!u) throw notFound("Không tìm thấy tài khoản.");
  return toMe(u);
}

/**
 * Sửa hồ sơ của chính mình (`handle`, `displayName`, `bio`, `photoKey`); không có trường nào thì trả hồ sơ hiện tại.
 * `photoKey` phải null hoặc nằm dưới tiền tố của chính user, không thì `validation_failed`. `handle` trùng thì `handle_taken`; sai định dạng thì `validation_failed`.
 */
export async function updateMe(deps: Pick<Deps, "db">, userId: string, patch: UpdateMeRequest): Promise<Me> {
  const set: Partial<typeof users.$inferInsert> = {};
  if (patch.handle !== undefined) set.handle = patch.handle;
  if (patch.displayName !== undefined) set.displayName = patch.displayName;
  if (patch.bio !== undefined) set.bio = patch.bio;
  if (patch.photoKey !== undefined) {
    // IDOR guard: only keys under this user's own prefix (spec/06-data.md, R2 layout) may be attached
    if (patch.photoKey !== null && !isOwnPhotoKey(userId, patch.photoKey))
      throw new AppError("validation_failed", "Ảnh đại diện không hợp lệ.", { field: "photoKey" });
    set.photoKey = patch.photoKey;
  }
  if (Object.keys(set).length === 0) return getMe(deps, userId);
  try {
    const [u] = await deps.db.update(users).set(set).where(eq(users.id, userId)).returning();
    if (!u) throw notFound("Không tìm thấy tài khoản.");
    return toMe(u);
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("handle_taken", "Tên người dùng này đã có người dùng.");
    // users_handle_format allows [a-z0-9_] only; protocol Handle also allows "."
    if (e instanceof Error && /users_handle_format/.test(String(e.cause ?? e.message)))
      throw new AppError("validation_failed", "Tên người dùng chỉ gồm chữ thường, số và dấu gạch dưới.");
    throw e;
  }
}

/** Lấy user theo handle; trả `null` nếu không có hoặc tài khoản đã bị xoá (`deletedAt`). */
export async function getUserByHandle(deps: Pick<Deps, "db">, handle: string): Promise<UserRow | null> {
  const [u] = await deps.db.select().from(users).where(eq(users.handle, handle)).limit(1);
  return u && !u.deletedAt ? u : null;
}

/**
 * Lấy hồ sơ công khai của một user theo handle.
 * Đếm số người theo dõi và đang theo dõi. `followedByMe` trả null nếu người xem chưa đăng nhập.
 * Ném `not_found` nếu không tìm thấy hoặc tài khoản đã bị xoá. Không bao giờ trả email.
 */
export async function getProfile(
  deps: Pick<Deps, "db">,
  handle: string,
  viewerUserId?: string | null,
): Promise<Profile> {
  const u = await getUserByHandle(deps, handle);
  if (!u) throw notFound("Không tìm thấy người dùng.");

  const [followersRes] = await deps.db
    .select({ count: count() })
    .from(follows)
    .where(and(eq(follows.targetKind, "user"), eq(follows.targetUserId, u.id)));

  const [followingRes] = await deps.db
    .select({ count: count() })
    .from(follows)
    .where(and(eq(follows.targetKind, "user"), eq(follows.followerId, u.id)));

  let followedByMe: boolean | null = null;
  if (viewerUserId) {
    const [f] = await deps.db
      .select({ id: follows.id })
      .from(follows)
      .where(
        and(
          eq(follows.followerId, viewerUserId),
          eq(follows.targetKind, "user"),
          eq(follows.targetUserId, u.id),
        ),
      )
      .limit(1);
    followedByMe = Boolean(f);
  }

  const stored = u.look ?? {};
  return {
    userId: u.id,
    handle: u.handle,
    displayName: u.displayName,
    photoKey: u.photoKey,
    bio: u.bio ?? "",
    look: { ...defaultLook, ...(stored as Partial<Look>) },
    userLevel: 1,
    followerCount: Number(followersRes?.count ?? 0),
    followingCount: Number(followingRes?.count ?? 0),
    followedByMe,
    createdAt: u.createdAt.toISOString(),
  };
}

const defaultNotifications = Object.fromEntries(
  NOTIFICATION_KINDS.map((kind) => {
    switch (kind) {
      case "meetup_invited":
      case "meetup_starting":
      case "streak_at_risk":
      case "focus_check":
      case "chat_dm":
        return [kind, { in_app: true, push: true, email: false }];
      case "space_invited":
        return [kind, { in_app: true, push: true, email: true }];
      default:
        return [kind, { in_app: true, push: false, email: false }];
    }
  }),
) as Record<NotificationKind, { in_app: boolean; push: boolean; email: boolean }>;

/** Giá trị mặc định của `UserSettings` khi chưa lưu cài đặt nào. */
export const DEFAULT_USER_SETTINGS: Omit<UserSettings, "revision" | "updatedAt"> = {
  version: USER_SETTINGS_VERSION,
  theme: "system",
  locale: "vi",
  timeZone: "Asia/Ho_Chi_Minh",
  notifications: defaultNotifications,
  privacy: {
    dmFrom: "shared_spaces",
    presenceVisibleTo: "shared_spaces",
    showFocusing: true,
  },
  focus: {
    defaultRhythm: "free",
    checkViaPush: true,
    unmuteOnBreak: false,
  },
  display: {
    showChatBubbles: true,
    showNamesAtMidZoom: true,
  },
  reducedMotion: "system",
};

/** Trộn cài đặt lưu trong DB với giá trị mặc định trong code. */
export function mergeUserSettingsWithDefaults(
  stored: Record<string, unknown> | null | undefined,
  revision: number,
  updatedAt: Date | string,
): UserSettings {
  const s = stored ?? {};
  const sPrivacy = (typeof s.privacy === "object" && s.privacy !== null ? s.privacy : {}) as Record<
    string,
    unknown
  >;
  const sFocus = (typeof s.focus === "object" && s.focus !== null ? s.focus : {}) as Record<string, unknown>;
  const sDisplay = (typeof s.display === "object" && s.display !== null ? s.display : {}) as Record<
    string,
    unknown
  >;
  const sNotifs = (
    typeof s.notifications === "object" && s.notifications !== null ? s.notifications : {}
  ) as Record<string, unknown>;

  const notifications: Record<string, { in_app: boolean; push: boolean; email: boolean }> = {};
  for (const kind of NOTIFICATION_KINDS) {
    const defaultKind = DEFAULT_USER_SETTINGS.notifications[kind];
    const customKind = (
      typeof sNotifs[kind] === "object" && sNotifs[kind] !== null ? sNotifs[kind] : {}
    ) as Record<string, unknown>;
    notifications[kind] = {
      in_app: typeof customKind.in_app === "boolean" ? customKind.in_app : defaultKind.in_app,
      push: typeof customKind.push === "boolean" ? customKind.push : defaultKind.push,
      email: typeof customKind.email === "boolean" ? customKind.email : defaultKind.email,
    };
  }

  const merged = {
    version: USER_SETTINGS_VERSION,
    revision,
    theme: (s.theme as UserSettings["theme"]) ?? DEFAULT_USER_SETTINGS.theme,
    locale: (s.locale as UserSettings["locale"]) ?? DEFAULT_USER_SETTINGS.locale,
    timeZone: typeof s.timeZone === "string" ? s.timeZone : DEFAULT_USER_SETTINGS.timeZone,
    notifications,
    privacy: {
      dmFrom: (sPrivacy.dmFrom as UserSettings["privacy"]["dmFrom"]) ?? DEFAULT_USER_SETTINGS.privacy.dmFrom,
      presenceVisibleTo:
        (sPrivacy.presenceVisibleTo as UserSettings["privacy"]["presenceVisibleTo"]) ??
        DEFAULT_USER_SETTINGS.privacy.presenceVisibleTo,
      showFocusing:
        typeof sPrivacy.showFocusing === "boolean"
          ? sPrivacy.showFocusing
          : DEFAULT_USER_SETTINGS.privacy.showFocusing,
    },
    focus: {
      defaultRhythm:
        (sFocus.defaultRhythm as UserSettings["focus"]["defaultRhythm"]) ??
        DEFAULT_USER_SETTINGS.focus.defaultRhythm,
      checkViaPush:
        typeof sFocus.checkViaPush === "boolean"
          ? sFocus.checkViaPush
          : DEFAULT_USER_SETTINGS.focus.checkViaPush,
      unmuteOnBreak:
        typeof sFocus.unmuteOnBreak === "boolean"
          ? sFocus.unmuteOnBreak
          : DEFAULT_USER_SETTINGS.focus.unmuteOnBreak,
    },
    display: {
      showChatBubbles:
        typeof sDisplay.showChatBubbles === "boolean"
          ? sDisplay.showChatBubbles
          : DEFAULT_USER_SETTINGS.display.showChatBubbles,
      showNamesAtMidZoom:
        typeof sDisplay.showNamesAtMidZoom === "boolean"
          ? sDisplay.showNamesAtMidZoom
          : DEFAULT_USER_SETTINGS.display.showNamesAtMidZoom,
    },
    reducedMotion: (s.reducedMotion as UserSettings["reducedMotion"]) ?? DEFAULT_USER_SETTINGS.reducedMotion,
    updatedAt: typeof updatedAt === "string" ? updatedAt : updatedAt.toISOString(),
  };

  return merged as UserSettings;
}

function deepMerge(base: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [key, val] of Object.entries(patch)) {
    if (val === undefined) continue;
    if (
      val !== null &&
      typeof val === "object" &&
      !Array.isArray(val) &&
      typeof out[key] === "object" &&
      out[key] !== null &&
      !Array.isArray(out[key])
    ) {
      out[key] = deepMerge(out[key] as Record<string, unknown>, val as Record<string, unknown>);
    } else {
      out[key] = val;
    }
  }
  return out;
}

/** Lấy cài đặt tài khoản của chính mình (bản đầy đủ đã trộn với mặc định trong code). */
export async function getUserSettings(deps: Pick<Deps, "db">, userId: string): Promise<UserSettings> {
  const user = await getUserById(deps, userId);
  if (!user) throw notFound("Không tìm thấy tài khoản.");

  const [row] = await deps.db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
  const stored = (row?.settings ?? {}) as Record<string, unknown>;
  const revision = row ? row.version : 0;
  const updatedAt = row ? row.updatedAt : user.createdAt;

  return mergeUserSettingsWithDefaults(stored, revision, updatedAt);
}

/** Kiểm tra chuỗi múi giờ IANA hợp lệ (hỗ trợ cả tên chuẩn và alias như Asia/Ho_Chi_Minh). */
export function isValidTimeZone(tz: string): boolean {
  if (!tz || typeof tz !== "string" || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Sửa từng phần cài đặt tài khoản (deep merge).
 * Nếu gửi `revision` khác revision hiện tại thì ném `conflict` (HTTP 409) kèm bản hiện tại trong `details`.
 */
export async function updateUserSettings(
  deps: Pick<Deps, "db" | "clock">,
  userId: string,
  patch: UpdateUserSettingsRequest,
): Promise<UserSettings> {
  if (patch.timeZone !== undefined && !isValidTimeZone(patch.timeZone)) {
    throw new AppError("validation_failed", "Múi giờ không hợp lệ.", { field: "timeZone" });
  }

  return await deps.db.transaction(async (tx) => {
    const user = await getUserById(deps, userId);
    if (!user) throw notFound("Không tìm thấy tài khoản.");

    const [row] = await tx.select().from(userSettings).where(eq(userSettings.userId, userId)).for("update");

    const currentRev = row ? row.version : 0;
    const currentStored = (row?.settings ?? {}) as Record<string, unknown>;
    const currentUpdatedAt = row ? row.updatedAt : user.createdAt;
    const currentFull = mergeUserSettingsWithDefaults(currentStored, currentRev, currentUpdatedAt);

    if (patch.revision !== undefined && patch.revision !== currentRev) {
      throw conflict("Cài đặt đã bị thay đổi trên thiết bị khác.", {
        current: currentFull,
      });
    }

    const { revision: _rev, ...changes } = patch;
    const newStored = deepMerge(currentStored, changes as Record<string, unknown>);
    const newRev = currentRev + 1;
    const now = deps.clock.now();

    if (row) {
      const [updated] = await tx
        .update(userSettings)
        .set({
          settings: newStored,
          version: newRev,
          updatedAt: now,
        })
        .where(and(eq(userSettings.userId, userId), eq(userSettings.version, currentRev)))
        .returning();

      if (!updated) {
        throw conflict("Cài đặt đã bị thay đổi trên thiết bị khác.", {
          current: currentFull,
        });
      }
    } else {
      try {
        await tx.insert(userSettings).values({
          userId,
          settings: newStored,
          version: 1,
          updatedAt: now,
        });
      } catch (e) {
        if (isUniqueViolation(e)) {
          throw conflict("Cài đặt đã bị thay đổi trên thiết bị khác.", {
            current: currentFull,
          });
        }
        throw e;
      }
    }

    return mergeUserSettingsWithDefaults(newStored, newRev, now);
  });
}
