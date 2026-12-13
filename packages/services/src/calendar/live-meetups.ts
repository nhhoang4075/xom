import { meetupStatus } from "@xom/core/rules";
import { schema } from "@xom/db";
import { and, eq, gt, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { meetups, meetupRsvps } = schema;
type MeetupRow = typeof meetups.$inferSelect;

export interface WorldLiveMeetup {
  meetup: {
    meetupId: string;
    title: string;
    zoneId: string | null;
    hostId: string;
    startsAt: number;
    endsAt: number;
  };
  reservesZone: boolean;
  invitedOnly: boolean;
  guestIds: string[];
}

export async function loadLiveMeetups(
  deps: Pick<Deps, "db">,
  spaceId: string,
  now: Date,
): Promise<WorldLiveMeetup[]> {
  const rows = await deps.db
    .select()
    .from(meetups)
    .where(
      and(
        eq(meetups.spaceId, spaceId),
        isNull(meetups.cancelledAt),
        isNotNull(meetups.zoneId),
        lte(meetups.startsAt, now),
        gt(meetups.endsAt, now),
      ),
    );
  return toWorld(deps, rows.filter(shownInWorld));
}

export async function loadMeetupForWorld(
  deps: Pick<Deps, "db">,
  meetupId: string,
  now: Date,
  started = false,
): Promise<{ spaceId: string; live: WorldLiveMeetup | null } | null> {
  const [row] = await deps.db.select().from(meetups).where(eq(meetups.id, meetupId)).limit(1);
  if (!row) return null;
  const status = meetupStatus(
    {
      startsAt: started ? Math.min(row.startsAt.getTime(), now.getTime()) : row.startsAt.getTime(),
      endsAt: row.endsAt.getTime(),
      cancelledAt: row.cancelledAt?.getTime() ?? null,
    },
    now.getTime(),
  );
  if (status !== "live" || !shownInWorld(row)) return { spaceId: row.spaceId, live: null };
  const [live] = await toWorld(deps, [row]);
  return { spaceId: row.spaceId, live: live ?? null };
}

export async function loadMeetupBrief(
  deps: Pick<Deps, "db">,
  meetupId: string,
): Promise<{ spaceId: string; meetup: WorldLiveMeetup["meetup"] } | null> {
  const [row] = await deps.db.select().from(meetups).where(eq(meetups.id, meetupId)).limit(1);
  if (!row || row.cancelledAt !== null) return null;
  return { spaceId: row.spaceId, meetup: briefOf(row) };
}

function briefOf(row: MeetupRow): WorldLiveMeetup["meetup"] {
  return {
    meetupId: row.id,
    title: row.title,
    zoneId: row.zoneId,
    hostId: row.hostId,
    startsAt: row.startsAt.getTime(),
    endsAt: row.endsAt.getTime(),
  };
}

function shownInWorld(row: MeetupRow): boolean {
  return row.zoneId !== null && (row.visibility === "members" || row.reserveZone);
}

async function toWorld(deps: Pick<Deps, "db">, rows: MeetupRow[]): Promise<WorldLiveMeetup[]> {
  if (rows.length === 0) return [];
  const invited = await deps.db
    .select({ meetupId: meetupRsvps.meetupId, userId: meetupRsvps.userId })
    .from(meetupRsvps)
    .where(
      and(
        inArray(
          meetupRsvps.meetupId,
          rows.map((r) => r.id),
        ),
        eq(meetupRsvps.invited, true),
      ),
    );
  return rows.map((row) => ({
    meetup: briefOf(row),
    reservesZone: row.reserveZone,
    invitedOnly: row.visibility === "invited",
    guestIds: [row.hostId, ...invited.filter((i) => i.meetupId === row.id).map((i) => i.userId)],
  }));
}
