import {
  FOCUS_RECAP_TITLE,
  focusEarnsRecap,
  gatheringRecapTitle,
  MEETUP,
  meetupOccurrenceId,
  meetupPresence,
  type PresenceInterval,
  RECAP,
} from "@xom/core/rules";
import { schema } from "@xom/db";
import type { RecapSource } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import { and, asc, eq, gt, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import { heldOccurrences, loadMeetupVisits, visitEnd } from "#src/calendar/meetup-attendance.ts";
import { meetupsWithOccurrenceId } from "#src/calendar/meetup-occurrence-lookup.ts";
import { seriesTouches } from "#src/calendar/meetup-occurrences.ts";
import { getVisibleMeetupRow } from "#src/calendar/meetups.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, forbidden, notFound } from "#src/shared/errors.ts";
import { requireMember } from "#src/spaces/spaces.ts";

const { focusSessions, gatheringMembers, gatherings, meetups, spaceMembers, spaces, zones, zoneVisits } =
  schema;

type SessionDeps = Pick<Deps, "db" | "clock">;
type MeetupRow = typeof meetups.$inferSelect;

export interface RecapSession {
  source: RecapSource;
  spaceId: string;
  title: string;
  zone: { id: string; name: string } | null;
  startedAt: Date;
  endedAt: Date;
  attendeeIds: string[];
  meetupId: string | null;
}

async function findGathering(deps: SessionDeps, source: RecapSource): Promise<RecapSession | null> {
  const [row] = await deps.db
    .select({ gathering: gatherings, zoneName: zones.name })
    .from(gatherings)
    .innerJoin(zones, eq(zones.id, gatherings.zoneId))
    .where(eq(gatherings.id, source.id))
    .limit(1);
  if (!row?.gathering.endedAt) return null;
  const { spaceId, zoneId, startedAt, endedAt } = row.gathering;
  const members = await deps.db
    .select({ userId: gatheringMembers.userId })
    .from(gatheringMembers)
    .where(eq(gatheringMembers.gatheringId, source.id))
    .orderBy(asc(gatheringMembers.joinedAt), asc(gatheringMembers.userId));
  return {
    source,
    spaceId,
    title: gatheringRecapTitle(row.zoneName),
    zone: { id: zoneId, name: row.zoneName },
    startedAt,
    endedAt,
    attendeeIds: members.map(({ userId }) => userId),
    meetupId: null,
  };
}

async function findFocusSession(deps: SessionDeps, source: RecapSource): Promise<RecapSession | null> {
  const [row] = await deps.db
    .select({ session: focusSessions, zoneName: zones.name })
    .from(focusSessions)
    .leftJoin(zones, eq(zones.id, focusSessions.zoneId))
    .where(eq(focusSessions.id, source.id))
    .limit(1);
  if (!row?.session.endedAt) return null;
  const { spaceId, userId, zoneId, startedAt, endedAt } = row.session;
  if (!focusEarnsRecap(startedAt.getTime(), endedAt.getTime())) return null;
  return {
    source,
    spaceId,
    title: FOCUS_RECAP_TITLE,
    zone: zoneId !== null && row.zoneName !== null ? { id: zoneId, name: row.zoneName } : null,
    startedAt,
    endedAt,
    attendeeIds: [userId],
    meetupId: null,
  };
}

function countedOccurrences(row: MeetupRow, endedAfter: number, now: number) {
  return heldOccurrences(row).flatMap(({ zoneId, reserveZone, ...occurrence }) =>
    reserveZone && zoneId !== null && occurrence.endsAt <= now && occurrence.endsAt > endedAfter
      ? [{ ...occurrence, zoneId }]
      : [],
  );
}

async function findMeetup(deps: SessionDeps, source: RecapSource): Promise<RecapSession | null> {
  const { occurrence: date, rows } = await meetupsWithOccurrenceId(deps, source.id);
  const [found] = rows.flatMap((row) =>
    countedOccurrences(row, 0, deps.clock.now().getTime())
      .filter(({ occurrence }) => occurrence === date)
      .map((occurrence) => ({ row, occurrence })),
  );
  if (!found) return null;
  const { row, occurrence } = found;
  const [startedAt, endedAt] = [new Date(occurrence.startsAt), new Date(occurrence.endsAt)];
  const [{ byUser }, [zone]] = await Promise.all([
    loadMeetupVisits(deps, {
      meetupId: row.id,
      zoneId: occurrence.zoneId,
      startsAt: startedAt,
      endsAt: endedAt,
    }),
    deps.db
      .select({ id: zones.id, name: zones.name })
      .from(zones)
      .where(eq(zones.id, occurrence.zoneId))
      .limit(1),
  ]);
  return {
    source,
    spaceId: row.spaceId,
    title: occurrence.title,
    zone: zone ?? null,
    startedAt,
    endedAt,
    attendeeIds: [...byUser]
      .filter(([, stays]) => meetupPresence(stays, occurrence, false) !== null)
      .map(([userId]) => userId),
    meetupId: row.id,
  };
}

export async function findRecapSession(deps: SessionDeps, source: RecapSource): Promise<RecapSession | null> {
  switch (source.kind) {
    case "gathering":
      return findGathering(deps, source);
    case "meetup":
      return findMeetup(deps, source);
    case "focus_session":
      return findFocusSession(deps, source);
  }
}

export async function seesRecapMeetup(
  deps: SessionDeps,
  userId: string,
  meetupId: string | null,
): Promise<boolean> {
  if (meetupId === null) return true;
  try {
    await getVisibleMeetupRow(deps, userId, meetupId);
    return true;
  } catch (error) {
    if (error instanceof AppError && (error.code === "not_found" || error.code === "forbidden")) return false;
    throw error;
  }
}

export async function requireRecapSession(
  deps: SessionDeps,
  userId: string,
  source: RecapSource,
): Promise<RecapSession> {
  const session = await findRecapSession(deps, source);
  if (!session?.attendeeIds.includes(userId) || !(await seesRecapMeetup(deps, userId, session.meetupId)))
    throw notFound("Không tìm thấy buổi này.");
  const { role } = await requireMember(deps, session.spaceId, userId);
  if (role === "guest") throw forbidden("Chỉ thành viên mới viết được bản tóm tắt.");
  return session;
}

const occurrenceSource = (row: MeetupRow, occurrence: string): RecapSource => ({
  kind: "meetup",
  id: meetupOccurrenceId(row.id, occurrence),
});

export async function listMeetupsEndedSince(deps: SessionDeps, since: Date): Promise<RecapSource[]> {
  const now = deps.clock.now();
  const rows = await deps.db.select().from(meetups).where(seriesTouches(since, now));
  return rows.flatMap((row) =>
    countedOccurrences(row, since.getTime(), now.getTime()).map(({ occurrence }) =>
      occurrenceSource(row, occurrence),
    ),
  );
}

export async function recapSourceOfEvent(
  deps: SessionDeps,
  event: Extract<BusEvent, { type: "gathering.ended" | "focus.ended" | "meetup.ended" }>,
): Promise<RecapSource | null> {
  if (event.type === "gathering.ended") return { kind: "gathering", id: event.data.gatheringId };
  if (event.type === "focus.ended") return { kind: "focus_session", id: event.data.focusSessionId };
  const { meetupId, startsAt } = event.data;
  const [row] = await deps.db.select().from(meetups).where(eq(meetups.id, meetupId)).limit(1);
  const held = row && heldOccurrences(row).find((occurrence) => occurrence.startsAt === startsAt);
  return held ? occurrenceSource(row, held.occurrence) : null;
}

export interface EndedRecapSource {
  source: RecapSource;
  endedAt: Date;
}

export async function listAttendedSources(deps: SessionDeps, userId: string): Promise<EndedRecapSource[]> {
  const now = deps.clock.now();
  const since = new Date(now.getTime() - RECAP.draftWindowMs);
  const memberships = await deps.db
    .select({ spaceId: spaceMembers.spaceId })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .where(and(eq(spaceMembers.userId, userId), ne(spaceMembers.role, "guest"), isNull(spaces.deletedAt)));
  const spaceIds = memberships.map(({ spaceId }) => spaceId);
  if (spaceIds.length === 0) return [];

  const [gathered, focused, attended] = await Promise.all([
    deps.db
      .select({ id: gatherings.id, endedAt: gatherings.endedAt })
      .from(gatheringMembers)
      .innerJoin(gatherings, eq(gatherings.id, gatheringMembers.gatheringId))
      .where(
        and(
          eq(gatheringMembers.userId, userId),
          inArray(gatherings.spaceId, spaceIds),
          gt(gatherings.endedAt, since),
        ),
      ),
    deps.db
      .select({ id: focusSessions.id, startedAt: focusSessions.startedAt, endedAt: focusSessions.endedAt })
      .from(focusSessions)
      .where(
        and(
          eq(focusSessions.userId, userId),
          inArray(focusSessions.spaceId, spaceIds),
          isNotNull(focusSessions.endedAt),
          gt(focusSessions.endedAt, since),
        ),
      ),
    listAttendedMeetups(deps, userId, spaceIds, since),
  ]);
  return [
    ...gathered.flatMap(({ id, endedAt }) =>
      endedAt ? [{ source: { kind: "gathering" as const, id }, endedAt }] : [],
    ),
    ...focused.flatMap(({ id, startedAt, endedAt }) =>
      endedAt && focusEarnsRecap(startedAt.getTime(), endedAt.getTime())
        ? [{ source: { kind: "focus_session" as const, id }, endedAt }]
        : [],
    ),
    ...attended,
  ];
}

async function listAttendedMeetups(
  deps: SessionDeps,
  userId: string,
  spaceIds: string[],
  since: Date,
): Promise<EndedRecapSource[]> {
  const now = deps.clock.now();
  const visits = await deps.db
    .select({ zoneId: zoneVisits.zoneId, enteredAt: zoneVisits.enteredAt, until: visitEnd })
    .from(zoneVisits)
    .where(
      and(
        eq(zoneVisits.userId, userId),
        inArray(zoneVisits.spaceId, spaceIds),
        or(
          isNull(zoneVisits.leftAt),
          gt(zoneVisits.leftAt, new Date(since.getTime() - MEETUP.maxDurationMs)),
        ),
      ),
    );
  const staysIn = new Map<string, PresenceInterval[]>();
  for (const { zoneId, enteredAt, until } of visits) {
    const stays = staysIn.get(zoneId) ?? [];
    stays.push({ enteredAt: enteredAt.getTime(), leftAt: until.getTime() });
    staysIn.set(zoneId, stays);
  }
  if (staysIn.size === 0) return [];

  const rows = await deps.db
    .select()
    .from(meetups)
    .where(and(inArray(meetups.spaceId, spaceIds), seriesTouches(since, now)));
  const attended: EndedRecapSource[] = [];
  for (const row of rows) {
    const sources = countedOccurrences(row, since.getTime(), now.getTime())
      .filter((occurrence) => meetupPresence(staysIn.get(occurrence.zoneId) ?? [], occurrence, false))
      .map(({ occurrence, endsAt }) => ({
        source: occurrenceSource(row, occurrence),
        endedAt: new Date(endsAt),
      }));
    if (sources.length > 0 && (await seesRecapMeetup(deps, userId, row.id))) attended.push(...sources);
  }
  return attended;
}
