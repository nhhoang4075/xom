import { DEFAULT_PRESENCE_AUDIENCE } from "@xom/core/rules";
import { schema } from "@xom/db";
import {
  canonicalTimeZone,
  deepMerge,
  matchTimeZone,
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
import { effectiveRewardTimeZone, scheduleRewardTimeZone } from "#src/users/reward-time-zone.ts";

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

export const DEFAULT_USER_SETTINGS: Omit<UserSettings, "revision" | "updatedAt"> = {
  version: USER_SETTINGS_VERSION,
  theme: "system",
  locale: "vi",
  timeZone: "Asia/Ho_Chi_Minh",
  notifications: defaultNotifications,
  privacy: {
    dmFrom: "shared_spaces",
    presenceVisibleTo: DEFAULT_PRESENCE_AUDIENCE,
    showFocusing: true,
  },
  focus: {
    defaultRhythm: "free",
    checkViaPush: true,
    unmuteOnBreak: false,
    autoJoinZoneRhythm: "ask",
  },
  display: {
    showChatBubbles: true,
    showNamesAtMidZoom: true,
  },
  reducedMotion: "system",
};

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
    timeZone:
      (typeof s.timeZone === "string" ? matchTimeZone(s.timeZone) : null) ?? DEFAULT_USER_SETTINGS.timeZone,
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
      autoJoinZoneRhythm:
        (sFocus.autoJoinZoneRhythm as UserSettings["focus"]["autoJoinZoneRhythm"]) ??
        DEFAULT_USER_SETTINGS.focus.autoJoinZoneRhythm,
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

export async function getUserSettings(
  deps: Pick<Deps, "db">,
  userId: string,
  rewardAtMs?: number,
): Promise<UserSettings> {
  const user = await getUserById(deps, userId);
  if (!user) throw notFound("Không tìm thấy tài khoản.");

  const [row] = await deps.db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
  const stored = (row?.settings ?? {}) as Record<string, unknown>;
  const revision = row ? row.version : 0;
  const updatedAt = row ? row.updatedAt : user.createdAt;

  const settings = mergeUserSettingsWithDefaults(stored, revision, updatedAt);
  if (rewardAtMs !== undefined) {
    settings.timeZone = effectiveRewardTimeZone(stored, settings.timeZone, rewardAtMs);
  }
  return settings;
}

export function isValidTimeZone(tz: string): boolean {
  return typeof tz === "string" && canonicalTimeZone(tz) === tz;
}

export async function updateUserSettings(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  userId: string,
  patch: z.output<typeof UpdateUserSettingsRequest>,
): Promise<UserSettings> {
  if (patch.timeZone !== undefined && !isValidTimeZone(patch.timeZone)) {
    throw new AppError("validation_failed", "Múi giờ không hợp lệ.", { field: "timeZone" });
  }

  const saved = await deps.db.transaction(async (tx) => {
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
    const now = deps.clock.now();
    const scheduled = changes.timeZone
      ? scheduleRewardTimeZone(currentStored, currentFull.timeZone, changes.timeZone, now.getTime())
      : {};
    const newStored = deepMerge(currentStored, { ...changes, ...scheduled });
    const newRev = currentRev + 1;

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

  if (patch.privacy?.showFocusing !== undefined) {
    await deps.eventBus.publish({
      busEventId: deps.ids.uuid(),
      type: "privacy.changed",
      v: 1,
      t: deps.clock.now().getTime(),
      spaceId: null,
      data: { userId },
    });
  }
  return saved;
}
