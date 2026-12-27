import { describe, expect, test } from "bun:test";
import { and, eq, isNull } from "drizzle-orm";
import {
  CALENDAR_FEED_PAST_DAYS,
  cancelMeetup,
  cancelMeetupOccurrence,
  createMeetup,
  getCalendarFeedToken,
  listMeetups,
  renderCalendarFeed,
  rotateCalendarFeedToken,
  setRsvp,
  updateMeetupOccurrence,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeSpace } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { calendarFeeds, meetups, spaceBans, spaceMembers, spaces, users } = schema;
const { deps, clock, signUp, codeOf } = useServices("calendar_feed");
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

async function setup() {
  const owner = (await signUp("owner")).user.id;
  const spaceId = await makeSpace(deps.db, owner);
  const join = async (role: "admin" | "member" | "guest") => {
    const userId = (await signUp(role)).user.id;
    await deps.db.insert(spaceMembers).values({ spaceId, userId, role });
    return userId;
  };
  return { owner, spaceId, join };
}

function event(title: string, overrides: Partial<Parameters<typeof createMeetup>[3]> = {}) {
  const start = clock.now().getTime() + HOUR_MS;
  return {
    title,
    description: "",
    kind: "meeting" as const,
    visibility: "members" as const,
    zoneId: null,
    reserveZone: false,
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + HOUR_MS).toISOString(),
    rrule: null,
    autoRhythm: null,
    createNotes: false,
    inviteeIds: [],
    ...overrides,
  };
}

const feedOf = async (userId: string) => renderCalendarFeed(deps, await getCalendarFeedToken(deps, userId));
const titlesOf = async (userId: string) =>
  [...(await feedOf(userId)).matchAll(/^SUMMARY:(.*)\r$/gm)].map((match) => match[1]);
const entriesOf = async (userId: string) =>
  (await feedOf(userId))
    .replaceAll("\r\n ", "")
    .split("BEGIN:VEVENT\r\n")
    .slice(1)
    .map((block) =>
      Object.fromEntries(
        block.split("\r\n").map((line) => {
          const colon = line.indexOf(":");
          return [line.slice(0, colon), line.slice(colon + 1)];
        }),
      ),
    );

describe("calendar feed (F-CAL-07)", () => {
  test("the token is stable, stored only as a hash, and rotating revokes the old one", async () => {
    const me = (await signUp()).user.id;
    const [first, again] = await Promise.all([
      getCalendarFeedToken(deps, me),
      getCalendarFeedToken(deps, me),
    ]);
    expect(again).toBe(first);
    const [row] = await deps.db.select().from(calendarFeeds).where(eq(calendarFeeds.userId, me));
    expect(JSON.stringify(row)).not.toContain(first);

    const next = await rotateCalendarFeedToken(deps, me);
    expect(next).not.toBe(first);
    expect(await getCalendarFeedToken(deps, me)).toBe(next);
    expect(await codeOf(renderCalendarFeed(deps, first))).toBe("gone");
    expect(await codeOf(renderCalendarFeed(deps, "unknown-token-0123456789"))).toBe("not_found");
    expect(await renderCalendarFeed(deps, next)).toContain("BEGIN:VCALENDAR");
    const active = await deps.db
      .select()
      .from(calendarFeeds)
      .where(and(eq(calendarFeeds.userId, me), isNull(calendarFeeds.revokedAt)));
    expect(active).toHaveLength(1);
  });

  test("a changed server secret replaces the link instead of returning a broken one", async () => {
    const me = (await signUp()).user.id;
    const first = await getCalendarFeedToken(deps, me);
    const changed = { ...deps, config: { ...deps.config, refreshTokenSecret: "another-secret-0123456789" } };
    const next = await getCalendarFeedToken(changed, me);
    expect(next).not.toBe(first);
    expect(await renderCalendarFeed(changed, next)).toContain("BEGIN:VCALENDAR");
    expect(await codeOf(renderCalendarFeed(changed, first))).toBe("gone");
  });

  test("an invited event is only in the feeds of people who may view it", async () => {
    const s = await setup();
    const [admin, host, invited, outsider, guest] = [
      await s.join("admin"),
      await s.join("member"),
      await s.join("member"),
      await s.join("member"),
      await s.join("guest"),
    ];
    await createMeetup(deps, host, s.spaceId, event("Chung"));
    const secret = await createMeetup(
      deps,
      host,
      s.spaceId,
      event("Riêng", { visibility: "invited", inviteeIds: [invited] }),
    );
    for (const viewer of [s.owner, admin, host, invited]) {
      expect((await titlesOf(viewer)).sort()).toEqual(["Chung", "Riêng"]);
    }
    for (const viewer of [outsider, guest]) expect(await titlesOf(viewer)).toEqual(["Chung"]);
    expect(await titlesOf((await signUp()).user.id)).toEqual([]);

    await setRsvp(deps, invited, secret.meetupId, { answer: "yes" });
    await deps.db
      .update(schema.meetupRsvps)
      .set({ invited: false })
      .where(eq(schema.meetupRsvps.userId, invited));
    expect(await titlesOf(invited)).toEqual(["Chung"]);
  });

  test("leaving, a ban and a deleted xóm remove its events", async () => {
    const s = await setup();
    const [left, banned] = [await s.join("member"), await s.join("member")];
    await createMeetup(deps, s.owner, s.spaceId, event("Họp"));
    expect(await titlesOf(left)).toEqual(["Họp"]);
    expect(await titlesOf(banned)).toEqual(["Họp"]);
    await deps.db.delete(spaceMembers).where(eq(spaceMembers.userId, left));
    await deps.db.insert(spaceBans).values({ spaceId: s.spaceId, userId: banned, bannedBy: s.owner });
    expect(await titlesOf(left)).toEqual([]);
    expect(await titlesOf(banned)).toEqual([]);
    await deps.db.update(spaces).set({ deletedAt: clock.now() }).where(eq(spaces.id, s.spaceId));
    expect(await titlesOf(s.owner)).toEqual([]);
  });

  test("a cancelled event stays as cancelled, old events drop out, and the link opens the event", async () => {
    const s = await setup();
    const cancelled = await createMeetup(deps, s.owner, s.spaceId, event("Huỷ"));
    await cancelMeetup(deps, s.owner, cancelled.meetupId);
    const old = await createMeetup(deps, s.owner, s.spaceId, event("Cũ"));
    const past = clock.now().getTime() - (CALENDAR_FEED_PAST_DAYS + 1) * 24 * HOUR_MS;
    await deps.db
      .update(meetups)
      .set({ startsAt: new Date(past - HOUR_MS), endsAt: new Date(past) })
      .where(eq(meetups.id, old.meetupId));
    const feed = (await feedOf(s.owner)).replaceAll("\r\n ", "");
    expect(feed).toContain(`UID:${cancelled.meetupId}@xom.app\r\n`);
    expect(feed).toContain(`URL:http://web.test/s/${s.spaceId}/meetups/${cancelled.meetupId}\r\n`);
    expect(feed).toContain("STATUS:CANCELLED\r\n");
    expect(feed).not.toContain("SUMMARY:Cũ");
  });

  test("a repeating event has one entry per occurrence with its own changes", async () => {
    const s = await setup();
    const series = await createMeetup(
      deps,
      s.owner,
      s.spaceId,
      event("Đứng", { rrule: "FREQ=DAILY;COUNT=3" }),
    );
    const { items } = await listMeetups(deps, s.owner, s.spaceId, {
      from: clock.now().toISOString(),
      to: new Date(clock.now().getTime() + 10 * DAY_MS).toISOString(),
    });
    const [first, second, third] = items.map((item) => item.occurrence);
    const moved = Date.parse(items[1]!.startsAt) + 2 * HOUR_MS;
    await updateMeetupOccurrence(deps, s.owner, series.meetupId, second!, {
      title: "Đổi giờ",
      startsAt: new Date(moved).toISOString(),
      endsAt: new Date(moved + HOUR_MS).toISOString(),
    });
    await cancelMeetupOccurrence(deps, s.owner, series.meetupId, third!);

    const entries = await entriesOf(s.owner);
    expect(entries.map((entry) => entry.UID)).toEqual(
      [first, second, third].map((date) => `${series.meetupId}-${date}@xom.app`),
    );
    expect(entries.map((entry) => entry.SUMMARY)).toEqual(["Đứng", "Đổi giờ", "Đứng"]);
    expect(entries.map((entry) => entry.STATUS)).toEqual(["CONFIRMED", "CONFIRMED", "CANCELLED"]);
    expect(entries[1]!.DTSTART).toBe(new Date(moved).toISOString().replace(/[-:]|\.\d{3}/g, ""));
    expect(entries[1]!.URL).toBe(
      `http://web.test/s/${s.spaceId}/meetups/${series.meetupId}?occurrence=${second}`,
    );
  });

  test("a long series keeps only the occurrences inside the feed window", async () => {
    const s = await setup();
    await createMeetup(deps, s.owner, s.spaceId, event("Tuần", { rrule: "FREQ=WEEKLY;COUNT=20" }));
    clock.advance((CALENDAR_FEED_PAST_DAYS + 10) * DAY_MS);
    expect(await entriesOf(s.owner)).toHaveLength(18);
  });

  test("the feed stops when the account asked to be deleted", async () => {
    const me = (await signUp()).user.id;
    const token = await getCalendarFeedToken(deps, me);
    await deps.db.update(users).set({ deletionRequestedAt: clock.now() }).where(eq(users.id, me));
    expect(await codeOf(renderCalendarFeed(deps, token))).toBe("not_found");
  });
});
