import { describe, expect, test } from "bun:test";
import type { EventBus } from "@xom/core/ports/event-bus";
import { UpdateMeetupRequest } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq } from "drizzle-orm";
import { keepStartedOccurrences, meetupOccurrences } from "#src/calendar/meetup-occurrences.ts";
import {
  cancelMeetup,
  cancelMeetupOccurrence,
  createMeetup,
  createSpace,
  getMeetup,
  listMeetups,
  listOccupiedZoneIds,
  listRsvps,
  setRsvp,
  updateMeetup,
  updateMeetupOccurrence,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { meetupRsvps, meetups, spaceBans, spaceMembers, spaces, zones } = schema;
const { deps, signUp, codeOf } = useServices("calendar");

const HOUR_MS = 60 * 60 * 1000;
const MIN_MS = 60 * 1000;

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
  const join = async (role: "admin" | "member" | "guest", label: string = role) => {
    const userId = (await signUp(label)).user.id;
    await deps.db.insert(spaceMembers).values({ spaceId: space.spaceId, userId, role });
    return userId;
  };
  return { owner, spaceId: space.spaceId, zoneId, join };
}

function windowFrom(offsetHours = 1, durationMs = HOUR_MS) {
  const start = deps.clock.now().getTime() + offsetHours * HOUR_MS;
  return {
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + durationMs).toISOString(),
  };
}

function input(
  overrides: Partial<Parameters<typeof createMeetup>[3]> = {},
): Parameters<typeof createMeetup>[3] {
  return {
    title: "Sự kiện",
    description: "",
    kind: "meeting",
    visibility: "members",
    zoneId: null,
    reserveZone: false,
    ...windowFrom(1, HOUR_MS),
    rrule: null,
    autoRhythm: null,
    createNotes: false,
    inviteeIds: [],
    ...overrides,
  };
}

describe("calendar meetups", () => {
  test("create, list, get, update, cancel and RSVP counts", async () => {
    const s = await setup();
    const member = await s.join("member", "m1");
    const other = await s.join("member", "m2");
    const times = windowFrom(1, HOUR_MS);

    const created = await createMeetup(deps, member, s.spaceId, {
      title: "Họp sprint",
      description: "Bàn tiến độ",
      kind: "meeting",
      visibility: "members",
      zoneId: s.zoneId,
      reserveZone: true,
      startsAt: times.startsAt,
      endsAt: times.endsAt,
      rrule: null,
      autoRhythm: null,
      createNotes: false,
      inviteeIds: [],
    });
    expect(created.title).toBe("Họp sprint");
    expect(created.rsvpCounts).toEqual({ yes: 0, maybe: 0, no: 0 });

    const listed = await listMeetups(deps, other, s.spaceId, {
      from: new Date(deps.clock.now().getTime() - HOUR_MS).toISOString(),
      to: new Date(deps.clock.now().getTime() + 5 * HOUR_MS).toISOString(),
    });
    expect(listed.items.map((m) => m.meetupId)).toContain(created.meetupId);

    const r1 = await setRsvp(deps, other, created.meetupId, { answer: "yes" });
    expect(r1.myRsvp).toBe("yes");
    expect(r1.rsvpCounts).toEqual({ yes: 1, maybe: 0, no: 0 });

    const r2 = await setRsvp(deps, other, created.meetupId, { answer: "maybe" });
    expect(r2.myRsvp).toBe("maybe");
    expect(r2.rsvpCounts).toEqual({ yes: 0, maybe: 1, no: 0 });

    const rsvps = await listRsvps(deps, member, created.meetupId);
    expect(rsvps.items).toHaveLength(1);
    expect(rsvps.items[0]?.answer).toBe("maybe");

    const updated = await updateMeetup(deps, member, created.meetupId, { title: "Họp sprint 2" });
    expect(updated.title).toBe("Họp sprint 2");

    await cancelMeetup(deps, s.owner, created.meetupId);
    const cancelled = await getMeetup(deps, member, created.meetupId);
    expect(cancelled.cancelledAt).not.toBeNull();
  });

  test("setRsvp publishes the saved answer counts", async () => {
    const s = await setup();
    const member = await s.join("member", "m1");
    const other = await s.join("member", "m2");
    const events: BusEvent[] = [];
    const eventBus: EventBus = {
      publish: async (event) => {
        events.push(event);
      },
      subscribe: async () => ({ stop: async () => {} }),
    };
    const eventDeps = { ...deps, eventBus };
    const created = await createMeetup(eventDeps, member, s.spaceId, input());

    const updated = await setRsvp(eventDeps, other, created.meetupId, { answer: "yes" });

    expect(events.at(-1)).toMatchObject({
      type: "meetup.rsvp_changed",
      spaceId: s.spaceId,
      data: {
        meetupId: created.meetupId,
        counts: { yes: 1, maybe: 0, no: 0 },
      },
    });
    expect(updated.rsvpCounts).toEqual({ yes: 1, maybe: 0, no: 0 });
    expect((await listRsvps(eventDeps, member, created.meetupId)).items).toHaveLength(1);
  });

  test("setRsvp does not broadcast counts of an invited-only meetup", async () => {
    const s = await setup();
    const member = await s.join("member", "m1");
    const other = await s.join("member", "m2");
    const events: BusEvent[] = [];
    const eventBus: EventBus = {
      publish: async (event) => {
        events.push(event);
      },
      subscribe: async () => ({ stop: async () => {} }),
    };
    const eventDeps = { ...deps, eventBus };
    const created = await createMeetup(eventDeps, member, s.spaceId, {
      ...input(),
      visibility: "invited",
      inviteeIds: [other],
    });
    events.length = 0;

    await setRsvp(eventDeps, other, created.meetupId, { answer: "yes" });

    expect(events.filter((event) => event.type === "meetup.rsvp_changed")).toHaveLength(0);
  });

  test("duration limits, permissions, invited visibility, and zone overlap", async () => {
    const s = await setup();
    const member = await s.join("member", "m1");
    const member2 = await s.join("member", "m2");
    const guest = await s.join("guest");
    const outsider = (await signUp("outsider")).user.id;

    const tooShort = windowFrom(1, 4 * MIN_MS);
    expect(
      await codeOf(
        createMeetup(deps, member, s.spaceId, {
          title: "Ngắn",
          description: "",
          kind: "other",
          visibility: "members",
          zoneId: null,
          reserveZone: false,
          ...tooShort,
          rrule: null,
          autoRhythm: null,
          createNotes: false,
          inviteeIds: [],
        }),
      ),
    ).toBe("validation_failed");

    const tooLong = windowFrom(1, 13 * HOUR_MS);
    expect(
      await codeOf(
        createMeetup(deps, member, s.spaceId, {
          title: "Dài",
          description: "",
          kind: "other",
          visibility: "members",
          zoneId: null,
          reserveZone: false,
          ...tooLong,
          rrule: null,
          autoRhythm: null,
          createNotes: false,
          inviteeIds: [],
        }),
      ),
    ).toBe("validation_failed");

    const valid = windowFrom(2, HOUR_MS);
    expect(
      await codeOf(
        createMeetup(deps, guest, s.spaceId, {
          title: "Khách",
          description: "",
          kind: "other",
          visibility: "members",
          zoneId: null,
          reserveZone: false,
          ...valid,
          rrule: null,
          autoRhythm: null,
          createNotes: false,
          inviteeIds: [],
        }),
      ),
    ).toBe("forbidden");

    const privateMeetup = await createMeetup(deps, member, s.spaceId, {
      title: "Riêng",
      description: "",
      kind: "meeting",
      visibility: "invited",
      zoneId: s.zoneId,
      reserveZone: true,
      ...valid,
      rrule: null,
      autoRhythm: null,
      createNotes: false,
      inviteeIds: [guest],
    });

    expect(await codeOf(getMeetup(deps, outsider, privateMeetup.meetupId))).toBe("not_found");
    expect(await codeOf(getMeetup(deps, member2, privateMeetup.meetupId))).toBe("not_found");
    expect((await getMeetup(deps, guest, privateMeetup.meetupId)).meetupId).toBe(privateMeetup.meetupId);

    expect(await codeOf(updateMeetup(deps, member2, privateMeetup.meetupId, { title: "Sửa lén" }))).toBe(
      "not_found",
    );

    expect(
      await codeOf(
        createMeetup(deps, member2, s.spaceId, {
          title: "Trùng phòng",
          description: "",
          kind: "work",
          visibility: "members",
          zoneId: s.zoneId,
          reserveZone: true,
          ...valid,
          rrule: null,
          autoRhythm: null,
          createNotes: false,
          inviteeIds: [],
        }),
      ),
    ).toBe("conflict");
  });

  test("two concurrent reservations of the same zone and time: only one succeeds", async () => {
    const s = await setup();
    const member = await s.join("member", "m1");
    const member2 = await s.join("member", "m2");
    const times = windowFrom(3, HOUR_MS);
    const results = await Promise.allSettled([
      createMeetup(deps, member, s.spaceId, input({ zoneId: s.zoneId, reserveZone: true, ...times })),
      createMeetup(deps, member2, s.spaceId, input({ zoneId: s.zoneId, reserveZone: true, ...times })),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected");
    expect(await codeOf(Promise.reject(rejected?.status === "rejected" ? rejected.reason : null))).toBe(
      "conflict",
    );
  });

  test("moving a meetup onto a reserved slot is a conflict", async () => {
    const s = await setup();
    const member = await s.join("member", "m1");
    const first = windowFrom(1, HOUR_MS);
    const second = windowFrom(3, HOUR_MS);
    await createMeetup(deps, member, s.spaceId, input({ zoneId: s.zoneId, reserveZone: true, ...first }));
    const other = await createMeetup(
      deps,
      member,
      s.spaceId,
      input({ zoneId: s.zoneId, reserveZone: true, ...second }),
    );
    expect(await codeOf(updateMeetup(deps, member, other.meetupId, first))).toBe("conflict");
  });

  describe("repeating meetups", () => {
    const DAY_MS = 24 * HOUR_MS;
    const at = (days: number, hours = 1) => {
      const start = deps.clock.now().getTime() + days * DAY_MS + hours * HOUR_MS;
      return {
        startsAt: new Date(start).toISOString(),
        endsAt: new Date(start + HOUR_MS).toISOString(),
      };
    };
    const range = (fromDay: number, toDay: number) => ({
      from: at(fromDay, 0).startsAt,
      to: at(toDay, 0).startsAt,
    });
    const daily = (count: number) => ({ ...at(0), rrule: `FREQ=DAILY;COUNT=${count}` });

    test("lists the occurrences inside the range only", async () => {
      const s = await setup();
      const created = await createMeetup(deps, s.owner, s.spaceId, input({ ...at(0), rrule: "FREQ=DAILY" }));
      const oneOff = await createMeetup(deps, s.owner, s.spaceId, input(at(3, 5)));
      expect(created).toMatchObject({ ...at(0), rrule: "FREQ=DAILY" });
      await setRsvp(deps, s.owner, created.meetupId, { answer: "yes" });

      const { items } = await listMeetups(deps, s.owner, s.spaceId, range(2, 5));
      expect(items.map((m) => [m.meetupId, m.startsAt])).toEqual([
        [created.meetupId, at(2).startsAt],
        [created.meetupId, at(3).startsAt],
        [oneOff.meetupId, at(3, 5).startsAt],
        [created.meetupId, at(4).startsAt],
      ]);
      expect(items[0]?.rsvpCounts.yes).toBe(1);
      expect((await listMeetups(deps, s.owner, s.spaceId, range(0, 400))).items).toHaveLength(53);
      expect((await listMeetups(deps, s.owner, s.spaceId, range(60, 400))).items).toEqual([]);
    });

    test("unsupported rules are rejected on create and update", async () => {
      const s = await setup();
      for (const rrule of ["FREQ=YEARLY", "FREQ=DAILY;COUNT=53"]) {
        expect(await codeOf(createMeetup(deps, s.owner, s.spaceId, input({ rrule })))).toBe(
          "validation_failed",
        );
      }
      const created = await createMeetup(deps, s.owner, s.spaceId, input());
      expect(await codeOf(updateMeetup(deps, s.owner, created.meetupId, { rrule: "FREQ=YEARLY" }))).toBe(
        "validation_failed",
      );
    });

    test("days follow the time zone of the xóm", async () => {
      const s = await setup();
      await deps.db.update(spaces).set({ timezone: "Europe/Berlin" }).where(eq(spaces.id, s.spaceId));
      await createMeetup(
        deps,
        s.owner,
        s.spaceId,
        input({
          startsAt: "2027-03-27T08:00:00.000Z",
          endsAt: "2027-03-27T09:00:00.000Z",
          rrule: "FREQ=DAILY;COUNT=2",
        }),
      );
      const { items } = await listMeetups(deps, s.owner, s.spaceId, {
        from: "2027-03-27T00:00:00.000Z",
        to: "2027-03-30T00:00:00.000Z",
      });
      expect(items.map((m) => m.startsAt)).toEqual(["2027-03-27T08:00:00.000Z", "2027-03-28T07:00:00.000Z"]);
    });

    test("editing the series moves every occurrence, and rrule null stops it", async () => {
      const s = await setup();
      const { meetupId } = await createMeetup(deps, s.owner, s.spaceId, input(daily(3)));
      await updateMeetup(deps, s.owner, meetupId, { title: "Mới", ...at(0, 3) });
      const moved = await listMeetups(deps, s.owner, s.spaceId, range(0, 9));
      expect(moved.items.map((m) => [m.title, m.startsAt])).toEqual([
        ["Mới", at(0, 3).startsAt],
        ["Mới", at(1, 3).startsAt],
        ["Mới", at(2, 3).startsAt],
      ]);
      await updateMeetup(deps, s.owner, meetupId, { rrule: null });
      expect((await listMeetups(deps, s.owner, s.spaceId, range(0, 9))).items).toHaveLength(1);
    });

    test("a reserved zone is checked for every occurrence", async () => {
      const s = await setup();
      const reserve = { zoneId: s.zoneId, reserveZone: true };
      const { meetupId } = await createMeetup(deps, s.owner, s.spaceId, input({ ...reserve, ...daily(5) }));
      const book = (times: Partial<Parameters<typeof input>[0]>) =>
        codeOf(createMeetup(deps, s.owner, s.spaceId, input({ ...reserve, ...times })));

      expect(await book(at(4))).toBe("conflict");
      expect(await book({ ...at(-3), rrule: "FREQ=DAILY;COUNT=4" })).toBe("conflict");
      const between = await createMeetup(deps, s.owner, s.spaceId, input({ ...reserve, ...at(3, 5) }));
      await createMeetup(deps, s.owner, s.spaceId, input({ ...reserve, ...at(5) }));
      expect(await codeOf(updateMeetup(deps, s.owner, meetupId, at(0, 5)))).toBe("conflict");
      expect(await codeOf(updateMeetup(deps, s.owner, between.meetupId, at(3)))).toBe("conflict");
      expect(await codeOf(updateMeetup(deps, s.owner, meetupId, { rrule: "FREQ=DAILY;COUNT=6" }))).toBe(
        "conflict",
      );

      const zonesAt = (day: number, hour: number) => {
        const { startsAt, endsAt } = at(day, hour);
        return listOccupiedZoneIds(deps.db, s.spaceId, new Date(startsAt), new Date(endsAt), {
          reservedOnly: true,
        });
      };
      expect(await zonesAt(2, 1)).toEqual(new Set([s.zoneId]));
      expect(await zonesAt(2, 2)).toEqual(new Set());

      await cancelMeetup(deps, s.owner, meetupId);
      expect(await zonesAt(2, 1)).toEqual(new Set());
      expect(
        (await createMeetup(deps, s.owner, s.spaceId, input({ ...reserve, ...at(4) }))).cancelledAt,
      ).toBe(null);
    });

    test("cancelling a series leaves past occurrences alone", async () => {
      const s = await setup();
      const { meetupId } = await createMeetup(
        deps,
        s.owner,
        s.spaceId,
        input({ ...at(-2), rrule: "FREQ=DAILY;COUNT=4" }),
      );
      await cancelMeetup(deps, s.owner, meetupId);
      const { items } = await listMeetups(deps, s.owner, s.spaceId, range(-3, 9));
      expect(items.map((m) => m.cancelledAt !== null)).toEqual([false, false, true, true]);
      expect((await getMeetup(deps, s.owner, meetupId)).cancelledAt).not.toBeNull();
    });
  });

  describe("a single occurrence", () => {
    const DAY_MS = 24 * HOUR_MS;
    const at = (days: number, hours = 1) => {
      const start = deps.clock.now().getTime() + days * DAY_MS + hours * HOUR_MS;
      return {
        startsAt: new Date(start).toISOString(),
        endsAt: new Date(start + HOUR_MS).toISOString(),
      };
    };
    const seriesOf = async (count = 4, overrides: Parameters<typeof input>[0] = {}) => {
      const s = await setup();
      const created = await createMeetup(
        deps,
        s.owner,
        s.spaceId,
        input({ ...at(0), rrule: `FREQ=DAILY;COUNT=${count}`, ...overrides }),
      );
      const list = async (fromDay = -30, toDay = 60) =>
        (
          await listMeetups(deps, s.owner, s.spaceId, {
            from: at(fromDay, 0).startsAt,
            to: at(toDay, 0).startsAt,
          })
        ).items;
      const dates = (await list()).map((m) => m.occurrence);
      return { ...s, meetupId: created.meetupId, list, dates };
    };
    const edit = (
      s: { owner: string; meetupId: string },
      occurrence: string | undefined,
      body: Parameters<typeof updateMeetupOccurrence>[4],
    ) => updateMeetupOccurrence(deps, s.owner, s.meetupId, occurrence!, body);

    test("editing it leaves the others alone and shares the RSVPs of the series", async () => {
      const s = await seriesOf();
      await setRsvp(deps, s.owner, s.meetupId, { answer: "yes" });
      const saved = await edit(s, s.dates[1], { title: "Riêng", ...at(1, 6) });
      expect(saved).toMatchObject({
        meetupId: s.meetupId,
        occurrence: s.dates[1],
        title: "Riêng",
        ...at(1, 6),
        myRsvp: "yes",
      });

      expect(await getMeetup(deps, s.owner, s.meetupId, s.dates[1])).toEqual(saved);
      expect((await getMeetup(deps, s.owner, s.meetupId)).occurrence).toBe(s.dates[0]!);
      expect(await codeOf(getMeetup(deps, s.owner, s.meetupId, "2020-01-01"))).toBe("not_found");

      const items = await s.list();
      expect(items.map((m) => [m.occurrence, m.title, m.startsAt, m.rsvpCounts.yes])).toEqual([
        [s.dates[0]!, "Sự kiện", at(0).startsAt, 1],
        [s.dates[1]!, "Riêng", at(1, 6).startsAt, 1],
        [s.dates[2]!, "Sự kiện", at(2).startsAt, 1],
        [s.dates[3]!, "Sự kiện", at(3).startsAt, 1],
      ]);
      await edit(s, s.dates[1], { description: "Mang laptop" });
      expect((await s.list())[1]).toMatchObject({ title: "Riêng", description: "Mang laptop", ...at(1, 6) });
    });

    test("cancelling it leaves the others alone and publishes meetup.updated", async () => {
      const s = await seriesOf();
      const events: BusEvent[] = [];
      const eventBus: EventBus = {
        publish: async (event) => {
          events.push(event);
        },
        subscribe: async () => ({ stop: async () => {} }),
      };
      const cancel = () => cancelMeetupOccurrence({ ...deps, eventBus }, s.owner, s.meetupId, s.dates[2]!);
      await cancel();
      await cancel();
      expect((await s.list()).map((m) => m.cancelledAt !== null)).toEqual([false, false, true, false]);
      expect((await getMeetup(deps, s.owner, s.meetupId)).cancelledAt).toBeNull();
      expect(events.map((event) => event.type)).toEqual(["meetup.updated"]);
      expect(await codeOf(edit(s, s.dates[2], { title: "Muộn" }))).toBe("conflict");
    });

    test("an occurrence moved outside the series is still found by date", async () => {
      const s = await seriesOf(3);
      await edit(s, s.dates[0], at(-5, 2));
      await edit(s, s.dates[2], at(20));
      expect((await s.list(-6, -4)).map((m) => m.occurrence)).toEqual([s.dates[0]!]);
      expect((await s.list(19, 21)).map((m) => m.occurrence)).toEqual([s.dates[2]!]);
      expect((await s.list(0, 2)).map((m) => m.occurrence)).toEqual([s.dates[1]!]);
    });

    test("editing the series keeps the exceptions whose date is still in it", async () => {
      const s = await seriesOf(4);
      await edit(s, s.dates[1], { title: "Riêng" });
      await cancelMeetupOccurrence(deps, s.owner, s.meetupId, s.dates[3]!);
      await updateMeetup(deps, s.owner, s.meetupId, { title: "Mới", kind: "fun", ...at(0, 3) });
      expect((await s.list()).map((m) => [m.title, m.kind, m.startsAt, m.cancelledAt !== null])).toEqual([
        ["Mới", "fun", at(0, 3).startsAt, false],
        ["Riêng", "fun", at(1, 3).startsAt, false],
        ["Mới", "fun", at(2, 3).startsAt, false],
        ["Mới", "fun", at(3, 3).startsAt, true],
      ]);
      await updateMeetup(deps, s.owner, s.meetupId, { rrule: "FREQ=DAILY;COUNT=3" });
      const [row] = await deps.db.select().from(meetups).where(eq(meetups.id, s.meetupId));
      expect(row?.exceptions).toEqual([{ occurrence: s.dates[1]!, title: "Riêng" }]);
      await updateMeetup(deps, s.owner, s.meetupId, { rrule: null });
      expect((await s.list()).map((m) => m.title)).toEqual(["Mới"]);
    });

    test("editing a series leaves the occurrences that have started as they were", async () => {
      const s = await setup();
      const { meetupId } = await createMeetup(
        deps,
        s.owner,
        s.spaceId,
        input({ ...at(-2), rrule: "FREQ=DAILY;COUNT=4", zoneId: s.zoneId, reserveZone: true }),
      );
      const list = async () =>
        (
          await listMeetups(deps, s.owner, s.spaceId, {
            from: at(-3).startsAt,
            to: at(9).startsAt,
          })
        ).items.map((m) => [m.title, m.startsAt, m.zoneId]);
      const past = [
        ["Sự kiện", at(-2).startsAt, s.zoneId],
        ["Sự kiện", at(-1).startsAt, s.zoneId],
      ];

      await updateMeetup(deps, s.owner, meetupId, {
        title: "Mới",
        zoneId: null,
        reserveZone: false,
        ...at(-2, 3),
      });
      expect(await list()).toEqual([
        ...past,
        ["Mới", at(0, 3).startsAt, null],
        ["Mới", at(1, 3).startsAt, null],
      ]);

      const renamed = await updateMeetup(deps, s.owner, meetupId, { title: "Mới nữa" });
      expect((await list()).slice(0, 2)).toEqual(past);
      for (const first of [renamed, await getMeetup(deps, s.owner, meetupId)]) {
        expect(first).toMatchObject({ title: "Sự kiện", startsAt: at(-2).startsAt, cancelledAt: null });
      }

      await updateMeetup(deps, s.owner, meetupId, { rrule: null });
      expect(await list()).toEqual([...past, ["Mới nữa", at(0, 3).startsAt, null]]);
    });

    test("repeating a one-off that has started keeps it as it was", async () => {
      const s = await setup();
      const list = async (meetupId: string) =>
        (await listMeetups(deps, s.owner, s.spaceId, { from: at(-3).startsAt, to: at(9).startsAt })).items
          .filter((m) => m.meetupId === meetupId)
          .map((m) => [m.title, m.startsAt, m.endsAt]);
      const { meetupId } = await createMeetup(deps, s.owner, s.spaceId, input(at(-2)));
      await updateMeetup(deps, s.owner, meetupId, {
        title: "Mới",
        rrule: "FREQ=DAILY;COUNT=4",
        ...at(-2, 3),
      });
      expect(await list(meetupId)).toEqual([
        ["Sự kiện", at(-2).startsAt, at(-2).endsAt],
        ["Mới", at(0, 3).startsAt, at(0, 3).endsAt],
        ["Mới", at(1, 3).startsAt, at(1, 3).endsAt],
      ]);

      const once = await createMeetup(deps, s.owner, s.spaceId, input(at(-1)));
      await updateMeetup(deps, s.owner, once.meetupId, at(-1, 3));
      expect(await list(once.meetupId)).toEqual([["Sự kiện", at(-1, 3).startsAt, at(-1, 3).endsAt]]);
    });

    test("a started occurrence kept through a series edit still counts as not cancelled", () => {
      const now = deps.clock.now().getTime();
      const series = {
        title: "Sự kiện",
        description: "",
        kind: "fun" as const,
        zoneId: null,
        reserveZone: false,
        startsAt: new Date(now - HOUR_MS / 2),
        endsAt: new Date(now + HOUR_MS / 2),
        rrule: "FREQ=DAILY;COUNT=3",
        timezone: "Asia/Ho_Chi_Minh",
        exceptions: [],
      };
      const edited = keepStartedOccurrences(series, { ...series, title: "Mới" }, now);
      expect(meetupOccurrences(edited).map((occurrence) => occurrence.cancelledAt)).toEqual([
        null,
        null,
        null,
      ]);
    });

    test("an occurrence that is live keeps its room through a series edit", async () => {
      const s = await setup();
      const reserve = { zoneId: s.zoneId, reserveZone: true };
      const { meetupId } = await createMeetup(
        deps,
        s.owner,
        s.spaceId,
        input({ ...reserve, ...at(0, -0.5), rrule: "FREQ=DAILY;COUNT=3" }),
      );
      expect(await codeOf(updateMeetup(deps, s.owner, meetupId, { zoneId: null, reserveZone: false }))).toBe(
        "no error",
      );
      expect(
        await codeOf(createMeetup(deps, s.owner, s.spaceId, input({ ...reserve, ...at(0, -0.5) }))),
      ).toBe("conflict");
    });

    test("a one-field edit of the series keeps its repeat rule and room", async () => {
      const s = await setup();
      const { meetupId } = await createMeetup(
        deps,
        s.owner,
        s.spaceId,
        input({ rrule: "FREQ=DAILY;COUNT=3", zoneId: s.zoneId, reserveZone: true, description: "Cũ" }),
      );
      const updated = await updateMeetup(
        deps,
        s.owner,
        meetupId,
        UpdateMeetupRequest.parse({ title: "Đổi tên" }),
      );
      expect(updated).toMatchObject({
        title: "Đổi tên",
        description: "Cũ",
        rrule: "FREQ=DAILY;COUNT=3",
        zoneId: s.zoneId,
        reserveZone: true,
      });
    });

    test("a reserved zone follows the exception", async () => {
      const reserve = { reserveZone: true };
      const s = await seriesOf(4);
      const book = (times: Parameters<typeof input>[0]) =>
        createMeetup(deps, s.owner, s.spaceId, input({ zoneId: s.zoneId, ...reserve, ...times }));
      const zonesAt = async (day: number, hour: number) => {
        const { startsAt, endsAt } = at(day, hour);
        return [
          ...(await listOccupiedZoneIds(deps.db, s.spaceId, new Date(startsAt), new Date(endsAt), {
            reservedOnly: true,
          })),
        ];
      };
      await book(at(1, 8));
      const room = { zoneId: s.zoneId, ...reserve };
      expect(await codeOf(edit(s, s.dates[1], { ...room, ...at(1, 8) }))).toBe("conflict");
      await edit(s, s.dates[1], { ...room, ...at(1, 6) });
      expect(await zonesAt(1, 6)).toEqual([s.zoneId]);
      expect(await zonesAt(1, 1)).toEqual([]);
      expect(await zonesAt(2, 1)).toEqual([]);
      expect(await codeOf(book(at(1, 6)))).toBe("conflict");
      await cancelMeetupOccurrence(deps, s.owner, s.meetupId, s.dates[1]!);
      expect(await zonesAt(1, 6)).toEqual([]);
      expect((await book(at(1, 6))).cancelledAt).toBeNull();
    });

    test("invalid edits are rejected", async () => {
      const s = await seriesOf(3);
      const member = await s.join("member");
      const [first, second] = s.dates;
      expect(await codeOf(updateMeetupOccurrence(deps, member, s.meetupId, first!, { title: "Lén" }))).toBe(
        "forbidden",
      );
      expect(await codeOf(cancelMeetupOccurrence(deps, member, s.meetupId, first!))).toBe("forbidden");
      expect(await codeOf(edit(s, "2020-01-01", { title: "Không có" }))).toBe("not_found");
      expect(await codeOf(edit(s, second, { rrule: null }))).toBe("validation_failed");
      expect(await codeOf(edit(s, second, { inviteeIds: [] }))).toBe("validation_failed");
      expect(await codeOf(edit(s, second, { reserveZone: true }))).toBe("validation_failed");
      expect(await codeOf(edit(s, second, { endsAt: at(1).startsAt }))).toBe("validation_failed");
      expect(await codeOf(edit(s, second, at(2)))).toBe("conflict");

      const oneOff = await createMeetup(deps, s.owner, s.spaceId, input());
      expect(await codeOf(cancelMeetupOccurrence(deps, s.owner, oneOff.meetupId, oneOff.occurrence))).toBe(
        "not_found",
      );
    });

    test("an occurrence that is over cannot be edited or cancelled", async () => {
      const s = await seriesOf(4, at(-2));
      expect(await codeOf(edit(s, s.dates[0], { title: "Muộn" }))).toBe("conflict");
      expect(await codeOf(cancelMeetupOccurrence(deps, s.owner, s.meetupId, s.dates[0]!))).toBe("conflict");
    });

    test("two edits at once both stay", async () => {
      const s = await seriesOf(4);
      await Promise.all([
        edit(s, s.dates[1], { title: "Một" }),
        edit(s, s.dates[2], { title: "Hai" }),
        cancelMeetupOccurrence(deps, s.owner, s.meetupId, s.dates[3]!),
      ]);
      expect((await s.list()).map((m) => [m.title, m.cancelledAt !== null])).toEqual([
        ["Sự kiện", false],
        ["Một", false],
        ["Hai", false],
        ["Sự kiện", true],
      ]);
    });
  });

  test("an edit keeps what another editor saved after it was read", async () => {
    const s = await setup();
    const created = await createMeetup(
      deps,
      s.owner,
      s.spaceId,
      input({ zoneId: s.zoneId, reserveZone: true }),
    );
    const other = {
      ...windowFrom(5, 2 * HOUR_MS),
      zoneId: null,
      reserveZone: false,
      rrule: "FREQ=DAILY;COUNT=3",
    };
    const db = new Proxy(deps.db, {
      get(target, key) {
        if (key !== "transaction") return Reflect.get(target, key, target);
        return async (run: Parameters<typeof deps.db.transaction>[0]) => {
          await updateMeetup(deps, s.owner, created.meetupId, UpdateMeetupRequest.parse(other));
          return target.transaction(run);
        };
      },
    });
    const saved = await updateMeetup(
      { ...deps, db },
      s.owner,
      created.meetupId,
      UpdateMeetupRequest.parse({ description: "Mang laptop" }),
    );
    expect(saved).toMatchObject({ ...other, description: "Mang laptop" });
  });

  test("deferred rhythm and notes options are rejected instead of ignored", async () => {
    const s = await setup();
    const member = await s.join("member");
    expect(await codeOf(createMeetup(deps, member, s.spaceId, input({ autoRhythm: "25_5" })))).toBe(
      "validation_failed",
    );
    expect(await codeOf(createMeetup(deps, member, s.spaceId, input({ createNotes: true })))).toBe(
      "validation_failed",
    );
  });

  test("banned members cannot view a meetup in a public xóm", async () => {
    const s = await setup();
    const member = await s.join("member");
    const created = await createMeetup(deps, s.owner, s.spaceId, input());
    await deps.db.update(spaces).set({ visibility: "public" }).where(eq(spaces.id, s.spaceId));
    await deps.db.insert(spaceBans).values({ spaceId: s.spaceId, userId: member, bannedBy: s.owner });

    expect(await codeOf(getMeetup(deps, member, created.meetupId))).toBe("forbidden");
    expect(await codeOf(setRsvp(deps, member, created.meetupId, { answer: "yes" }))).toBe("forbidden");
  });

  test("publishes meetup lifecycle events for worker reminders", async () => {
    const s = await setup();
    const member = await s.join("member");
    const events: BusEvent[] = [];
    const eventBus: EventBus = {
      publish: async (event) => {
        events.push(event);
      },
      subscribe: async () => ({ stop: async () => {} }),
    };
    const eventDeps = { ...deps, eventBus };
    const created = await createMeetup(eventDeps, member, s.spaceId, input());
    await updateMeetup(eventDeps, member, created.meetupId, { title: "Updated meetup" });
    await cancelMeetup(eventDeps, member, created.meetupId);

    expect(events.map((event) => event.type)).toEqual([
      "meetup.created",
      "meetup.updated",
      "meetup.cancelled",
    ]);
    expect(events[0]).toMatchObject({
      spaceId: s.spaceId,
      data: { meetupId: created.meetupId, hostId: member },
    });
  });

  test("invitees must be members of the xóm", async () => {
    const s = await setup();
    const member = await s.join("member", "m1");
    const member2 = await s.join("member", "m2");
    const outsider = (await signUp("outsider")).user.id;
    expect(
      await codeOf(
        createMeetup(deps, member, s.spaceId, input({ visibility: "invited", inviteeIds: [outsider] })),
      ),
    ).toBe("validation_failed");
    expect(
      await codeOf(
        createMeetup(
          deps,
          member,
          s.spaceId,
          input({ visibility: "invited", inviteeIds: ["00000000-0000-4000-8000-000000000000"] }),
        ),
      ),
    ).toBe("validation_failed");

    const created = await createMeetup(
      deps,
      member,
      s.spaceId,
      input({ visibility: "invited", inviteeIds: [member2, member2] }),
    );
    expect((await getMeetup(deps, member2, created.meetupId)).meetupId).toBe(created.meetupId);

    expect(
      await codeOf(updateMeetup(deps, member, created.meetupId, { inviteeIds: [member2, outsider] })),
    ).toBe("validation_failed");

    const member3 = await s.join("member", "m3");
    await updateMeetup(deps, member, created.meetupId, { inviteeIds: [member3] });
    expect(await codeOf(getMeetup(deps, member2, created.meetupId))).toBe("not_found");
    expect((await getMeetup(deps, member3, created.meetupId)).meetupId).toBe(created.meetupId);
    const invited = await deps.db
      .select()
      .from(meetupRsvps)
      .where(and(eq(meetupRsvps.meetupId, created.meetupId), eq(meetupRsvps.invited, true)));
    expect(invited.map((r) => r.userId)).toEqual([member3]);
  });
});
