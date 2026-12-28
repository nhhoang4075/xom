import { arrivalWindowStart, DAY_MS, meetupPresence, type PresenceInterval } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { MeetupAttendance } from "@xom/protocol";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import { and, asc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { meetupOccurrences, seriesTouches } from "#src/calendar/meetup-occurrences.ts";
import { getVisibleMeetupRow } from "#src/calendar/meetups.ts";
import type { Deps } from "#src/shared/deps.ts";
import { notFound } from "#src/shared/errors.ts";
import { stableBusEventId } from "#src/shared/stable-bus-event-id.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { meetupAttendance, meetupRsvps, meetups, users, zoneVisits } = schema;

const SETTLE_MS = 60_000;
const LOOKBACK_MS = 7 * DAY_MS;

export const visitEnd = sql<Date>`coalesce(${zoneVisits.leftAt}, ${zoneVisits.lastSeenAt})`.mapWith(
  zoneVisits.lastSeenAt,
);

export interface EndedOccurrence {
  meetupId: string;
  zoneId: string;
  startsAt: Date;
  endsAt: Date;
}

export interface EndedMeetup extends Omit<EndedOccurrence, "zoneId"> {
  spaceId: string;
  hostId: string;
  zoneId: string | null;
  uncounted: EndedOccurrence | null;
}

export function heldOccurrences(row: typeof meetups.$inferSelect) {
  const cancelledAt = row.cancelledAt?.getTime() ?? null;
  return meetupOccurrences(row).filter(
    (occurrence) =>
      occurrence.cancelledAt === null && (cancelledAt === null || cancelledAt >= occurrence.endsAt),
  );
}

export async function listEndedMeetups(deps: Pick<Deps, "db" | "clock">): Promise<EndedMeetup[]> {
  const now = deps.clock.now().getTime();
  const latestEnd = now - SETTLE_MS;
  const earliestEnd = now - LOOKBACK_MS;
  const rows = await deps.db
    .select()
    .from(meetups)
    .where(seriesTouches(new Date(earliestEnd), new Date(latestEnd)));
  const ended = rows.flatMap((row) =>
    heldOccurrences(row)
      .filter((occurrence) => occurrence.endsAt <= latestEnd && occurrence.endsAt > earliestEnd)
      .map((occurrence) => ({ row, occurrence })),
  );
  if (ended.length === 0) return [];
  const countedRows = await deps.db
    .selectDistinct({ meetupId: meetupAttendance.meetupId, startsAt: meetupAttendance.occurrenceStartsAt })
    .from(meetupAttendance)
    .where(
      inArray(
        meetupAttendance.meetupId,
        ended.map(({ row }) => row.id),
      ),
    );
  const counted = new Set(countedRows.map((row) => `${row.meetupId}:${row.startsAt.getTime()}`));
  return ended
    .sort((a, b) => a.occurrence.endsAt - b.occurrence.endsAt)
    .map(({ row, occurrence }) => {
      const meetupId = row.id;
      const { zoneId } = occurrence;
      const startsAt = new Date(occurrence.startsAt);
      const endsAt = new Date(occurrence.endsAt);
      const needsCounting = occurrence.reserveZone && !counted.has(`${meetupId}:${occurrence.startsAt}`);
      return {
        meetupId,
        spaceId: row.spaceId,
        hostId: row.hostId,
        zoneId,
        startsAt,
        endsAt,
        uncounted: needsCounting && zoneId !== null ? { meetupId, zoneId, startsAt, endsAt } : null,
      };
    });
}

export async function publishMeetupEnded(
  deps: Pick<Deps, "clock" | "eventBus">,
  { meetupId, spaceId, hostId, zoneId, startsAt, endsAt }: EndedMeetup,
): Promise<void> {
  const data = { meetupId, hostId, zoneId, startsAt: startsAt.getTime(), endsAt: endsAt.getTime() };
  await deps.eventBus.publish(
    {
      busEventId: await stableBusEventId(
        meetupId,
        `meetup.ended:${meetupId}:${data.startsAt}:${data.endsAt}`,
      ),
      type: "meetup.ended",
      v: BUS_EVENT_VERSION,
      t: deps.clock.now().getTime(),
      spaceId,
      data,
    },
    { deduplicate: true },
  );
}

export async function loadMeetupVisits(
  deps: Pick<Deps, "db">,
  { meetupId, zoneId, startsAt, endsAt }: EndedOccurrence,
): Promise<{ byUser: Map<string, PresenceInterval[]>; saidYes: Set<string> }> {
  const windowStart = new Date(arrivalWindowStart(startsAt.getTime()));
  const [visits, yesRows] = await Promise.all([
    deps.db
      .select({ userId: zoneVisits.userId, enteredAt: zoneVisits.enteredAt, until: visitEnd })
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
  return { byUser, saidYes };
}

export async function recordAttendance(
  deps: Pick<Deps, "db" | "clock">,
  ended: EndedOccurrence,
): Promise<number> {
  const { meetupId, startsAt, endsAt } = ended;
  const { byUser, saidYes } = await loadMeetupVisits(deps, ended);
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

function attendanceStart(row: typeof meetups.$inferSelect, key: string | undefined, now: number): Date {
  const occurrences = meetupOccurrences(row);
  if (key !== undefined) {
    const named = occurrences.find((occurrence) => occurrence.occurrence === key);
    if (!named) throw notFound("Không tìm thấy buổi này.");
    return new Date(named.startsAt);
  }
  if (row.rrule === null) return row.startsAt;
  const started = heldOccurrences(row)
    .map((occurrence) => occurrence.startsAt)
    .filter((startsAt) => startsAt <= now);
  return started.length > 0 ? new Date(Math.max(...started)) : row.startsAt;
}

export async function listAttendance(
  deps: Pick<Deps, "db" | "clock">,
  actorId: string,
  meetupId: string,
  occurrence?: string,
): Promise<{ items: MeetupAttendance[] }> {
  const { row } = await getVisibleMeetupRow(deps, actorId, meetupId);
  const startsAt = attendanceStart(row, occurrence, deps.clock.now().getTime());
  const rows = await deps.db
    .select({ attendance: meetupAttendance, user: users })
    .from(meetupAttendance)
    .innerJoin(users, eq(users.id, meetupAttendance.userId))
    .where(and(eq(meetupAttendance.meetupId, meetupId), eq(meetupAttendance.occurrenceStartsAt, startsAt)))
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
