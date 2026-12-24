import { arrivalWindowStart, DAY_MS, meetupPresence, type PresenceInterval } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { MeetupAttendance } from "@xom/protocol";
import { and, asc, eq, gt, gte, isNull, lt, lte, notExists, or, sql } from "drizzle-orm";
import { getVisibleMeetupRow } from "#src/calendar/meetups.ts";
import type { Deps } from "#src/shared/deps.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { meetupAttendance, meetupRsvps, meetups, users, zoneVisits } = schema;

const SETTLE_MS = 60_000;
const LOOKBACK_MS = 7 * DAY_MS;

export interface EndedOccurrence {
  meetupId: string;
  zoneId: string;
  startsAt: Date;
  endsAt: Date;
}

export async function listUncountedOccurrences(deps: Pick<Deps, "db" | "clock">): Promise<EndedOccurrence[]> {
  const now = deps.clock.now().getTime();
  const rows = await deps.db
    .select({
      meetupId: meetups.id,
      zoneId: meetups.zoneId,
      startsAt: meetups.startsAt,
      endsAt: meetups.endsAt,
    })
    .from(meetups)
    .where(
      and(
        eq(meetups.reserveZone, true),
        or(isNull(meetups.cancelledAt), gte(meetups.cancelledAt, meetups.endsAt)),
        lte(meetups.endsAt, new Date(now - SETTLE_MS)),
        gt(meetups.endsAt, new Date(now - LOOKBACK_MS)),
        notExists(
          deps.db
            .select({ one: sql`1` })
            .from(meetupAttendance)
            .where(
              and(
                eq(meetupAttendance.meetupId, meetups.id),
                eq(meetupAttendance.occurrenceStartsAt, meetups.startsAt),
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(meetups.endsAt));
  return rows.flatMap(({ zoneId, ...row }) => (zoneId === null ? [] : [{ ...row, zoneId }]));
}

export async function recordAttendance(
  deps: Pick<Deps, "db" | "clock">,
  { meetupId, zoneId, startsAt, endsAt }: EndedOccurrence,
): Promise<number> {
  const until = sql<Date>`coalesce(${zoneVisits.leftAt}, ${zoneVisits.lastSeenAt})`.mapWith(
    zoneVisits.lastSeenAt,
  );
  const windowStart = new Date(arrivalWindowStart(startsAt.getTime()));
  const [visits, yesRows] = await Promise.all([
    deps.db
      .select({ userId: zoneVisits.userId, enteredAt: zoneVisits.enteredAt, until })
      .from(zoneVisits)
      .where(
        and(
          eq(zoneVisits.zoneId, zoneId),
          lt(zoneVisits.enteredAt, endsAt),
          or(gt(zoneVisits.leftAt, windowStart), isNull(zoneVisits.leftAt)),
        ),
      ),
    deps.db
      .select({ userId: meetupRsvps.userId })
      .from(meetupRsvps)
      .where(and(eq(meetupRsvps.meetupId, meetupId), eq(meetupRsvps.answer, "yes"))),
  ]);
  const saidYes = new Set(yesRows.map((row) => row.userId));
  const byUser = new Map<string, PresenceInterval[]>();
  for (const visit of visits) {
    const stays = byUser.get(visit.userId) ?? [];
    stays.push({ enteredAt: visit.enteredAt.getTime(), leftAt: visit.until.getTime() });
    byUser.set(visit.userId, stays);
  }

  const occurrence = { startsAt: startsAt.getTime(), endsAt: endsAt.getTime() };
  const createdAt = deps.clock.now();
  const attendees = [...byUser].flatMap(([userId, stays]) => {
    const presence = meetupPresence(stays, occurrence, saidYes.has(userId));
    if (!presence) return [];
    return [
      {
        meetupId,
        occurrenceStartsAt: startsAt,
        userId,
        firstEnteredAt: new Date(presence.firstEnteredAt),
        presentSeconds: Math.floor(presence.presentMs / 1000),
        onTime: presence.onTime,
        createdAt,
      },
    ];
  });
  if (attendees.length === 0) return 0;
  const inserted = await deps.db
    .insert(meetupAttendance)
    .values(attendees)
    .onConflictDoNothing()
    .returning({ userId: meetupAttendance.userId });
  return inserted.length;
}

export async function listAttendance(
  deps: Pick<Deps, "db">,
  actorId: string,
  meetupId: string,
): Promise<{ items: MeetupAttendance[] }> {
  const { row } = await getVisibleMeetupRow(deps, actorId, meetupId);
  const rows = await deps.db
    .select({ attendance: meetupAttendance, user: users })
    .from(meetupAttendance)
    .innerJoin(users, eq(users.id, meetupAttendance.userId))
    .where(
      and(eq(meetupAttendance.meetupId, meetupId), eq(meetupAttendance.occurrenceStartsAt, row.startsAt)),
    )
    .orderBy(asc(meetupAttendance.firstEnteredAt), asc(meetupAttendance.userId));
  return {
    items: rows.map(({ attendance, user }) => ({
      user: toUserSummary(user),
      firstSeenAt: attendance.firstEnteredAt.toISOString(),
      minutes: Math.floor(attendance.presentSeconds / 60),
      onTime: attendance.onTime,
    })),
  };
}
