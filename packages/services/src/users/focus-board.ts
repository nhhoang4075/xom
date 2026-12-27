import {
  DAY_MS,
  dayIndex,
  dayKeyOfDay,
  dayStart,
  focusStatsByDay,
  focusStatsFirstDay,
} from "@xom/core/rules";
import { schema } from "@xom/db";
import type { FocusSession, FocusStats } from "@xom/protocol";
import { and, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { focusSessionWork } from "#src/users/focus-session-work.ts";
import { effectiveRewardTimeZone } from "#src/users/reward-time-zone.ts";
import { mergeUserSettingsWithDefaults } from "#src/users/settings.ts";

const { focusSessions, userSettings } = schema;

const QUERY_MARGIN_MS = 2 * DAY_MS;

export async function getMyFocusStats(
  deps: Pick<Deps, "db" | "clock">,
  userId: string,
  opts: { days: number },
): Promise<FocusStats> {
  const now = deps.clock.now();
  const [saved] = await deps.db
    .select({ settings: userSettings.settings })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);
  const settings = saved?.settings ?? {};
  const chosen = mergeUserSettingsWithDefaults(settings, 0, now).timeZone;
  const timeZoneAt = (at: number) => effectiveRewardTimeZone(settings, chosen, at);
  const timeZone = timeZoneAt(now.getTime());
  const today = dayIndex(now.getTime(), timeZone);
  const since = dayStart(focusStatsFirstDay(today, opts.days), timeZone) - QUERY_MARGIN_MS;

  const sessions = await deps.db
    .select()
    .from(focusSessions)
    .where(
      and(
        eq(focusSessions.userId, userId),
        gte(focusSessions.startedAt, new Date(since)),
        isNotNull(focusSessions.endedAt),
      ),
    );
  const stats = focusStatsByDay(
    sessions.flatMap((session) => focusSessionWork(session, timeZoneAt)),
    today,
    opts.days,
  );
  return {
    todayMinutes: stats.todayMinutes,
    weekMinutes: stats.weekMinutes,
    daily: stats.daily.map(({ day, minutes }) => ({ date: dayKeyOfDay(day), minutes })),
  };
}

export async function listMyFocusSessions(
  deps: { db: Deps["db"]; config: Pick<Deps["config"], "cursorSecret"> },
  userId: string,
  opts: { cursor?: string | undefined; limit: number },
): Promise<{ items: FocusSession[]; nextCursor: string | null }> {
  const after = opts.cursor
    ? await decodeCursor(deps.config.cursorSecret, "focus_sessions", opts.cursor)
    : null;
  const rows = await deps.db
    .select({ session: focusSessions, startedAtRaw: sql<string>`${focusSessions.startedAt}::text` })
    .from(focusSessions)
    .where(
      and(
        eq(focusSessions.userId, userId),
        after
          ? sql`(${focusSessions.startedAt}, ${focusSessions.id}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(focusSessions.startedAt), desc(focusSessions.id))
    .limit(opts.limit + 1);
  const pageRows = rows.slice(0, opts.limit);
  const last = pageRows.at(-1);
  return {
    items: pageRows.map(({ session }) => ({
      focusSessionId: session.id,
      spaceId: session.spaceId,
      zoneId: session.zoneId,
      rhythm: session.rhythm,
      label: null,
      startedAt: session.startedAt.toISOString(),
      endedAt: session.endedAt?.toISOString() ?? null,
      focusedMinutes: Math.floor((session.focusedSeconds ?? 0) / 60),
      endReason: session.endReason,
    })),
    nextCursor:
      rows.length > opts.limit && last
        ? await encodeCursor(deps.config.cursorSecret, "focus_sessions", {
            sortKey: last.startedAtRaw,
            id: last.session.id,
          })
        : null,
  };
}
