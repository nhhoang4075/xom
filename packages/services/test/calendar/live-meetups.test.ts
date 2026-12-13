import { describe, expect, test } from "bun:test";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { BusEvent } from "@xom/protocol/bus";
import { eq } from "drizzle-orm";
import {
  cancelMeetup,
  createMeetup,
  createSpace,
  loadLiveMeetups,
  loadMeetupForWorld,
  runMeetupClock,
  updateMeetup,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { spaceMembers, zones } = schema;
const { deps, signUp } = useServices("live_meetups");
const MIN_MS = 60 * 1000;

function capture() {
  const events: BusEvent[] = [];
  const eventBus: EventBus = {
    publish: async (e) => {
      events.push(e);
    },
    subscribe: async () => ({ stop: async () => {} }) as never,
  };
  return { d: { ...deps, eventBus }, events };
}

async function setup() {
  const owner = (await signUp("owner")).user.id;
  const space = await createSpace(deps, owner, {
    name: "Xóm lịch",
    templateKey: "team_office",
    visibility: "private",
    description: "",
  });
  const zoneRows = await deps.db.select().from(zones).where(eq(zones.spaceId, space.spaceId));
  const zoneId = zoneRows.find((z) => z.zoneKey === "meeting-a")!.id;
  const join = async (label: string) => {
    const userId = (await signUp(label)).user.id;
    await deps.db.insert(spaceMembers).values({ spaceId: space.spaceId, userId, role: "member" });
    return userId;
  };
  return { owner, spaceId: space.spaceId, zoneId, join };
}

const at = (offsetMin: number) => new Date(deps.clock.now().getTime() + offsetMin * MIN_MS).toISOString();

const base = {
  description: "",
  kind: "meeting" as const,
  rrule: null,
  autoRhythm: null,
  createNotes: false,
  inviteeIds: [] as string[],
};

describe("meetups for the world", () => {
  test("create, update and cancel publish meetup.* bus events with the space id", async () => {
    const s = await setup();
    const host = await s.join("host");
    const { d, events } = capture();
    const m = await createMeetup(d, host, s.spaceId, {
      ...base,
      title: "Họp",
      visibility: "members",
      zoneId: s.zoneId,
      reserveZone: true,
      startsAt: at(30),
      endsAt: at(90),
    });
    await updateMeetup(d, host, m.meetupId, { startsAt: at(40) });
    await cancelMeetup(d, host, m.meetupId);
    expect(events.map((e) => [e.type, e.spaceId])).toEqual([
      ["meetup.created", s.spaceId],
      ["meetup.updated", s.spaceId],
      ["meetup.cancelled", s.spaceId],
    ]);
    expect(events[0]?.data).toMatchObject({
      meetupId: m.meetupId,
      hostId: host,
      zoneId: s.zoneId,
      startsAt: Date.parse(at(30)),
      endsAt: Date.parse(at(90)),
    });
    expect(events[1]?.data).toMatchObject({ startsAt: Date.parse(at(40)) });
  });

  test("live meetups with a hosting zone, with host and invitees as guests", async () => {
    const s = await setup();
    const host = await s.join("host");
    const guest = await s.join("guest1");
    const { d } = capture();
    const live = await createMeetup(d, host, s.spaceId, {
      ...base,
      title: "Riêng",
      visibility: "invited",
      inviteeIds: [guest],
      zoneId: s.zoneId,
      reserveZone: true,
      startsAt: at(10),
      endsAt: at(70),
    });
    await createMeetup(d, host, s.spaceId, {
      ...base,
      title: "Không có phòng",
      visibility: "members",
      zoneId: null,
      reserveZone: false,
      startsAt: at(10),
      endsAt: at(70),
    });
    await createMeetup(d, host, s.spaceId, {
      ...base,
      title: "Sau",
      visibility: "members",
      zoneId: s.zoneId,
      reserveZone: true,
      startsAt: at(80),
      endsAt: at(100),
    });

    expect(await loadLiveMeetups(deps, s.spaceId, new Date(Date.parse(at(5))))).toEqual([]);
    const during = await loadLiveMeetups(deps, s.spaceId, new Date(Date.parse(at(20))));
    expect(during).toHaveLength(1);
    expect(during[0]).toMatchObject({
      meetup: { meetupId: live.meetupId, title: "Riêng", zoneId: s.zoneId, hostId: host },
      reservesZone: true,
      invitedOnly: true,
    });
    expect([...(during[0]?.guestIds ?? [])].sort()).toEqual([host, guest].sort());
    expect(await loadLiveMeetups(deps, s.spaceId, new Date(Date.parse(at(70))))).toEqual([]);

    const early = await loadMeetupForWorld(deps, live.meetupId, new Date(Date.parse(at(10)) - 500));
    expect(early?.live).toBeNull();
    const started = await loadMeetupForWorld(deps, live.meetupId, new Date(Date.parse(at(10)) - 500), true);
    expect(started?.live?.meetup.meetupId).toBe(live.meetupId);

    await cancelMeetup(d, host, live.meetupId);
    expect(await loadLiveMeetups(deps, s.spaceId, new Date(Date.parse(at(20))))).toEqual([]);
    expect(
      (await loadMeetupForWorld(deps, live.meetupId, new Date(Date.parse(at(20))), true))?.live,
    ).toBeNull();
  });

  test("the clock job publishes start and end only while the stored time still matches", async () => {
    const s = await setup();
    const host = await s.join("host");
    const { d, events } = capture();
    const m = await createMeetup(d, host, s.spaceId, {
      ...base,
      title: "Họp",
      visibility: "members",
      zoneId: s.zoneId,
      reserveZone: true,
      startsAt: at(10),
      endsAt: at(40),
    });
    events.length = 0;
    expect(await runMeetupClock(d, { meetupId: m.meetupId, kind: "start", at: Date.parse(at(10)) })).toBe(
      true,
    );
    expect(await runMeetupClock(d, { meetupId: m.meetupId, kind: "end", at: Date.parse(at(40)) })).toBe(true);
    expect(events.map((e) => e.type)).toEqual(["meetup.started", "meetup.ended"]);
    expect(events[1]).toMatchObject({
      spaceId: s.spaceId,
      data: { meetupId: m.meetupId, hostId: host, zoneId: s.zoneId, endsAt: Date.parse(at(40)) },
    });

    await updateMeetup(d, host, m.meetupId, { startsAt: at(15) });
    events.length = 0;
    expect(await runMeetupClock(d, { meetupId: m.meetupId, kind: "start", at: Date.parse(at(10)) })).toBe(
      false,
    );
    await cancelMeetup(d, host, m.meetupId);
    events.length = 0;
    expect(await runMeetupClock(d, { meetupId: m.meetupId, kind: "end", at: Date.parse(at(40)) })).toBe(
      false,
    );
    expect(events).toEqual([]);
  });
});
