import { isGuestExpired } from "@xom/core/rules";
import { schema } from "@xom/db";
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { toIcalendar } from "#src/calendar/icalendar.ts";
import { seriesEndsFrom } from "#src/calendar/meetup-occurrences.ts";
import { occurrenceViews } from "#src/calendar/meetups.ts";
import type { Deps } from "#src/shared/deps.ts";
import { gone, notFound, unauthenticated } from "#src/shared/errors.ts";
import { hmacSha256Base64Url, sha256Hex } from "#src/shared/hash.ts";

const { calendarFeeds, meetupRsvps, meetups, spaceBans, spaceMembers, spaces, users, zones } = schema;

export const CALENDAR_FEED_PAST_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

function feedTokenOf(deps: Pick<Deps, "config">, feedId: string): Promise<string> {
  return hmacSha256Base64Url(deps.config.refreshTokenSecret, `calendar_feed:${feedId}`);
}

async function feedToken(
  deps: Pick<Deps, "db" | "clock" | "ids" | "config">,
  userId: string,
  keepCurrent: boolean,
): Promise<string> {
  return deps.db.transaction(async (tx) => {
    const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    if (!user) throw unauthenticated();
    const active = and(eq(calendarFeeds.userId, userId), isNull(calendarFeeds.revokedAt));
    if (keepCurrent) {
      const [current] = await tx.select().from(calendarFeeds).where(active);
      if (current) {
        const token = await feedTokenOf(deps, current.id);
        if ((await sha256Hex(token)) === current.tokenHash) return token;
      }
    }
    const now = deps.clock.now();
    const id = deps.ids.uuid();
    const token = await feedTokenOf(deps, id);
    await tx.update(calendarFeeds).set({ revokedAt: now }).where(active);
    await tx.insert(calendarFeeds).values({ id, userId, tokenHash: await sha256Hex(token), createdAt: now });
    return token;
  });
}

export function getCalendarFeedToken(
  deps: Pick<Deps, "db" | "clock" | "ids" | "config">,
  userId: string,
): Promise<string> {
  return feedToken(deps, userId, true);
}

export function rotateCalendarFeedToken(
  deps: Pick<Deps, "db" | "clock" | "ids" | "config">,
  userId: string,
): Promise<string> {
  return feedToken(deps, userId, false);
}

export async function renderCalendarFeed(
  deps: Pick<Deps, "db" | "clock" | "config">,
  token: string,
): Promise<string> {
  const [feed] = await deps.db
    .select({
      userId: calendarFeeds.userId,
      revokedAt: calendarFeeds.revokedAt,
      guestExpiresAt: users.guestExpiresAt,
    })
    .from(calendarFeeds)
    .innerJoin(users, eq(users.id, calendarFeeds.userId))
    .where(
      and(
        eq(calendarFeeds.tokenHash, await sha256Hex(token)),
        isNull(users.deletedAt),
        isNull(users.deletionRequestedAt),
      ),
    );
  if (!feed || isGuestExpired(feed.guestExpiresAt, deps.clock.now()))
    throw notFound("Không tìm thấy liên kết lịch.");
  if (feed.revokedAt) throw gone("Liên kết lịch này đã được đổi. Hãy lấy liên kết mới trong Xóm.");

  const { userId } = feed;
  const now = deps.clock.now();
  const from = new Date(now.getTime() - CALENDAR_FEED_PAST_DAYS * DAY_MS);
  const rows = await deps.db
    .select({ meetup: meetups, spaceName: spaces.name })
    .from(meetups)
    .innerJoin(spaces, and(eq(spaces.id, meetups.spaceId), isNull(spaces.deletedAt)))
    .innerJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, userId)))
    .leftJoin(spaceBans, and(eq(spaceBans.spaceId, spaces.id), eq(spaceBans.userId, userId)))
    .leftJoin(meetupRsvps, and(eq(meetupRsvps.meetupId, meetups.id), eq(meetupRsvps.userId, userId)))
    .where(
      and(
        isNull(spaceBans.userId),
        seriesEndsFrom(from),
        or(
          eq(meetups.visibility, "members"),
          eq(meetups.hostId, userId),
          inArray(spaceMembers.role, ["owner", "admin"]),
          eq(meetupRsvps.invited, true),
        ),
      ),
    )
    .orderBy(asc(meetups.startsAt), asc(meetups.id));

  const entries = rows.flatMap(({ meetup, spaceName }) =>
    occurrenceViews(meetup)
      .filter((view) => view.endsAt >= from)
      .map((view) => ({ view, spaceName })),
  );
  entries.sort((a, b) => a.view.startsAt.getTime() - b.view.startsAt.getTime());
  const zoneIds = [...new Set(entries.flatMap(({ view }) => view.zoneId ?? []))];
  const zoneRows = zoneIds.length
    ? await deps.db.select({ id: zones.id, name: zones.name }).from(zones).where(inArray(zones.id, zoneIds))
    : [];
  const zoneNames = new Map(zoneRows.map((zone) => [zone.id, zone.name]));

  return toIcalendar(
    "Lịch Xóm",
    entries.map(({ view, spaceName }) => {
      const repeats = view.rrule !== null;
      const zoneName = view.zoneId === null ? undefined : zoneNames.get(view.zoneId);
      const path = `/s/${view.spaceId}/meetups/${view.id}`;
      return {
        uid: repeats ? `${view.id}-${view.occurrence}@xom.app` : `${view.id}@xom.app`,
        startsAt: view.startsAt,
        endsAt: view.endsAt,
        updatedAt: view.updatedAt,
        title: view.title,
        description: view.description ?? "",
        location: zoneName ? `${zoneName}, ${spaceName}` : spaceName,
        url: new URL(
          repeats ? `${path}?occurrence=${view.occurrence}` : path,
          deps.config.webOrigin,
        ).toString(),
        cancelled: view.cancelledAt !== null,
      };
    }),
    now,
  );
}
