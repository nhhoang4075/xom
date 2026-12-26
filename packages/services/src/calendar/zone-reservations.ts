import { can, DAY_MS, type EffectiveOccurrence, overlaps, type Role } from "@xom/core/rules";
import type { ZoneReservation } from "@xom/core/sim";
import { type DbOrTx, schema } from "@xom/db";
import { and, eq, isNull, ne, or, sql } from "drizzle-orm";
import { meetupOccurrences, seriesTouches } from "#src/calendar/meetup-occurrences.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, forbidden, notFound } from "#src/shared/errors.ts";

const { meetups, meetupRsvps, zones } = schema;

const RESERVATION_HORIZON_MS = 3660 * DAY_MS;

export async function ensureZoneForMeetup(
  db: DbOrTx,
  spaceId: string,
  role: Role,
  { zoneId, reserveZone }: { zoneId: string | null; reserveZone: boolean },
): Promise<void> {
  if (zoneId === null) {
    if (reserveZone) throw new AppError("validation_failed", "Cần chọn phòng khi giữ chỗ.");
    return;
  }
  const [zone] = await db
    .select({ id: zones.id })
    .from(zones)
    .where(and(eq(zones.id, zoneId), eq(zones.spaceId, spaceId)))
    .limit(1);
  if (!zone) throw notFound("Không tìm thấy phòng.");
  if (reserveZone && !can(role, "meetup.reserve_zone")) {
    throw forbidden("Bạn không có quyền giữ chỗ phòng này.");
  }
}

const reservedZone = (occurrence: EffectiveOccurrence): string | null =>
  occurrence.reserveZone && occurrence.cancelledAt === null ? occurrence.zoneId : null;

export async function reserveZones(
  tx: DbOrTx,
  spaceId: string,
  occurrences: readonly EffectiveOccurrence[],
  excludeMeetupId?: string,
): Promise<void> {
  const wanted = occurrences.filter((occurrence) => reservedZone(occurrence) !== null);
  if (wanted.length === 0) return;
  const zoneIds = [...new Set(wanted.map(reservedZone))].sort();
  for (const zoneId of zoneIds) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`meetup_zone:${zoneId}`}, 0))`);
  }

  const from = new Date(Math.min(...wanted.map((occurrence) => occurrence.startsAt)));
  const to = new Date(Math.max(...wanted.map((occurrence) => occurrence.endsAt)));
  const rows = await tx
    .select()
    .from(meetups)
    .where(
      and(
        eq(meetups.spaceId, spaceId),
        isNull(meetups.cancelledAt),
        seriesTouches(from, to),
        excludeMeetupId === undefined ? undefined : ne(meetups.id, excludeMeetupId),
      ),
    );
  const taken = rows.flatMap(meetupOccurrences).filter((occurrence) => reservedZone(occurrence) !== null);
  if (wanted.some((o) => taken.some((t) => reservedZone(o) === reservedZone(t) && overlaps(o, t)))) {
    throw conflict("Phòng đã được giữ chỗ trong khoảng thời gian này.");
  }
}

export async function loadZoneReservations(
  deps: Pick<Deps, "db">,
  spaceId: string,
  now: Date,
): Promise<ZoneReservation[]> {
  const horizon = new Date(now.getTime() + RESERVATION_HORIZON_MS);
  const rows = await deps.db
    .select({ meetup: meetups, passUserId: meetupRsvps.userId })
    .from(meetups)
    .leftJoin(
      meetupRsvps,
      and(
        eq(meetupRsvps.meetupId, meetups.id),
        or(
          and(eq(meetups.visibility, "invited"), eq(meetupRsvps.invited, true)),
          and(eq(meetups.visibility, "members"), eq(meetupRsvps.answer, "yes")),
        ),
      ),
    )
    .where(and(eq(meetups.spaceId, spaceId), isNull(meetups.cancelledAt), seriesTouches(now, horizon)));

  const series = new Map<string, { row: (typeof rows)[number]["meetup"]; allowedUserIds: Set<string> }>();
  for (const { meetup, passUserId } of rows) {
    let entry = series.get(meetup.id);
    if (!entry) {
      entry = { row: meetup, allowedUserIds: new Set([meetup.hostId]) };
      series.set(meetup.id, entry);
    }
    if (passUserId) entry.allowedUserIds.add(passUserId);
  }

  return [...series.values()]
    .flatMap(({ row, allowedUserIds }) =>
      meetupOccurrences(row).flatMap((occurrence) => {
        const zoneId = reservedZone(occurrence);
        if (zoneId === null || occurrence.endsAt <= now.getTime()) return [];
        return [
          {
            meetup: {
              meetupId: row.id,
              title: occurrence.title,
              zoneId,
              hostId: row.hostId,
              startsAt: occurrence.startsAt,
              endsAt: occurrence.endsAt,
            },
            inviteOnly: row.visibility === "invited",
            allowedUserIds,
          },
        ];
      }),
    )
    .sort(
      (a, b) => a.meetup.startsAt - b.meetup.startsAt || a.meetup.meetupId.localeCompare(b.meetup.meetupId),
    );
}
