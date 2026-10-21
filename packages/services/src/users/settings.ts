import { schema } from "@xom/db";
import {
  deepMerge,
  NOTIFICATION_KINDS,
  type UpdateUserSettingsRequest,
  USER_SETTINGS_VERSION,
  type UserSettings,
} from "@xom/protocol";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, isUniqueViolation, notFound } from "#src/shared/errors.ts";
import { getUserById } from "#src/users/profile.ts";

type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

const { userSettings } = schema;

const defaultNotifications = Object.fromEntries(
  NOTIFICATION_KINDS.map((kind) => {
    switch (kind) {
      case "meetup_invited":
      case "meetup_starting":
      case "streak_at_risk":
      case "focus_check":
      case "chat_dm":
      case "knock":
      case "mention":
        return [kind, { in_app: true, push: true, email: false }];
      case "space_invited":
        return [kind, { in_app: true, push: true, email: true }];
      case "weekly_digest":
        return [kind, { in_app: false, push: false, email: true }];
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
  patch: z.output<typeof UpdateUserSettingsRequest>,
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
