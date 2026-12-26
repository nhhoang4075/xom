import { schema } from "@xom/db";
import { and, asc, eq, gte, inArray, isNull, or } from "drizzle-orm";
import { toIcalendar } from "#src/calendar/icalendar.ts";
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
    .select({ userId: calendarFeeds.userId, revokedAt: calendarFeeds.revokedAt })
    .from(calendarFeeds)
    .innerJoin(users, eq(users.id, calendarFeeds.userId))
    .where(
      and(
        eq(calendarFeeds.tokenHash, await sha256Hex(token)),
        isNull(users.deletedAt),
        isNull(users.deletionRequestedAt),
      ),
    );
  if (!feed) throw notFound("Không tìm thấy liên kết lịch.");
  if (feed.revokedAt) throw gone("Liên kết lịch này đã được đổi. Hãy lấy liên kết mới trong Xóm.");

  const { userId } = feed;
  const now = deps.clock.now();
  const rows = await deps.db
    .select({ meetup: meetups, spaceName: spaces.name, zoneName: zones.name })
    .from(meetups)
    .innerJoin(spaces, and(eq(spaces.id, meetups.spaceId), isNull(spaces.deletedAt)))
    .innerJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, userId)))
    .leftJoin(spaceBans, and(eq(spaceBans.spaceId, spaces.id), eq(spaceBans.userId, userId)))
    .leftJoin(meetupRsvps, and(eq(meetupRsvps.meetupId, meetups.id), eq(meetupRsvps.userId, userId)))
    .leftJoin(zones, eq(zones.id, meetups.zoneId))
    .where(
      and(
        isNull(spaceBans.userId),
        gte(meetups.endsAt, new Date(now.getTime() - CALENDAR_FEED_PAST_DAYS * DAY_MS)),
        or(
          eq(meetups.visibility, "members"),
          eq(meetups.hostId, userId),
          inArray(spaceMembers.role, ["owner", "admin"]),
          eq(meetupRsvps.invited, true),
        ),
      ),
    )
    .orderBy(asc(meetups.startsAt), asc(meetups.id));

  return toIcalendar(
    "Lịch Xóm",
    rows.map(({ meetup, spaceName, zoneName }) => ({
      uid: `${meetup.id}@xom.app`,
      startsAt: meetup.startsAt,
      endsAt: meetup.endsAt,
      updatedAt: meetup.updatedAt,
      title: meetup.title,
      description: meetup.description ?? "",
      location: zoneName ? `${zoneName}, ${spaceName}` : spaceName,
      url: new URL(`/s/${meetup.spaceId}/meetups/${meetup.id}`, deps.config.webOrigin).toString(),
      cancelled: meetup.cancelledAt !== null,
    })),
    now,
  );
}
