import type { ZoneReservation } from "@xom/core/sim";
import { schema } from "@xom/db";
import { and, asc, eq, gt, isNotNull, isNull } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { meetups, meetupRsvps } = schema;

export async function loadZoneReservations(
  deps: Pick<Deps, "db">,
  spaceId: string,
  now: Date,
): Promise<ZoneReservation[]> {
  const rows = await deps.db
    .select({
      meetupId: meetups.id,
      title: meetups.title,
      zoneId: meetups.zoneId,
      hostId: meetups.hostId,
      startsAt: meetups.startsAt,
      endsAt: meetups.endsAt,
      visibility: meetups.visibility,
      inviteeId: meetupRsvps.userId,
    })
    .from(meetups)
    .leftJoin(meetupRsvps, and(eq(meetupRsvps.meetupId, meetups.id), eq(meetupRsvps.invited, true)))
    .where(
      and(
        eq(meetups.spaceId, spaceId),
        eq(meetups.reserveZone, true),
        isNotNull(meetups.zoneId),
        isNull(meetups.cancelledAt),
        gt(meetups.endsAt, now),
      ),
    )
    .orderBy(asc(meetups.startsAt), asc(meetups.id));

  const reservations = new Map<string, ZoneReservation & { allowedUserIds: Set<string> }>();
  for (const row of rows) {
    let reservation = reservations.get(row.meetupId);
    if (!reservation) {
      reservation = {
        meetup: {
          meetupId: row.meetupId,
          title: row.title,
          zoneId: row.zoneId,
          hostId: row.hostId,
          startsAt: row.startsAt.getTime(),
          endsAt: row.endsAt.getTime(),
        },
        inviteOnly: row.visibility === "invited",
        allowedUserIds: new Set([row.hostId]),
      };
      reservations.set(row.meetupId, reservation);
    }
    if (row.inviteeId) reservation.allowedUserIds.add(row.inviteeId);
  }
  return [...reservations.values()];
}
