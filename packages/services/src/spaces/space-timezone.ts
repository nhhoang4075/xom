import type { SpaceTimezoneState } from "@xom/core/rules";
import { settleSpaceTimezone } from "@xom/core/rules";
import { schema } from "@xom/db";
import { matchTimeZone } from "@xom/protocol";
import { eq } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { DEFAULT_USER_SETTINGS } from "#src/users/settings.ts";

type SpaceTimezoneColumns = Pick<
  typeof schema.spaces.$inferSelect,
  "timezone" | "timezoneChangedAt" | "pendingTimezone" | "timezoneEffectiveAt"
>;

export function spaceTimezoneState(row: SpaceTimezoneColumns): SpaceTimezoneState | null {
  if (row.timezone === null) return null;
  return {
    timezone: row.timezone,
    timezoneChangedAt: row.timezoneChangedAt?.getTime() ?? null,
    pendingTimezone: row.pendingTimezone,
    timezoneEffectiveAt: row.timezoneEffectiveAt?.getTime() ?? null,
  };
}

export function spaceTimezoneColumns(state: SpaceTimezoneState): SpaceTimezoneColumns {
  return {
    timezone: state.timezone,
    timezoneChangedAt: state.timezoneChangedAt === null ? null : new Date(state.timezoneChangedAt),
    pendingTimezone: state.pendingTimezone,
    timezoneEffectiveAt: state.timezoneEffectiveAt === null ? null : new Date(state.timezoneEffectiveAt),
  };
}

export function effectiveSpaceTimezone(row: SpaceTimezoneColumns, now: number): string | null {
  const state = spaceTimezoneState(row);
  return state ? settleSpaceTimezone(state, now).timezone : null;
}

export async function creatorTimezone(deps: Pick<Deps, "db">, userId: string): Promise<string> {
  const [row] = await deps.db
    .select({ settings: schema.userSettings.settings })
    .from(schema.userSettings)
    .where(eq(schema.userSettings.userId, userId));
  const stored = row?.settings.timeZone;
  return (typeof stored === "string" ? matchTimeZone(stored) : null) ?? DEFAULT_USER_SETTINGS.timeZone;
}
