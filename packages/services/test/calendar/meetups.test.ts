import { describe, expect, test } from "bun:test";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq } from "drizzle-orm";
import {
  cancelMeetup,
  createMeetup,
  createSpace,
  getMeetup,
  listMeetups,
  listRsvps,
  setRsvp,
  updateMeetup,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { meetupRsvps, spaceBans, spaceMembers, spaces, zones } = schema;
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

  test("a repeating rule is rejected until F-CAL-02 exists", async () => {
    const s = await setup();
    const member = await s.join("member", "m1");
    expect(await codeOf(createMeetup(deps, member, s.spaceId, input({ rrule: "FREQ=WEEKLY" })))).toBe(
      "validation_failed",
    );
    const created = await createMeetup(deps, member, s.spaceId, input());
    expect(created.rrule).toBeNull();
    expect(await codeOf(updateMeetup(deps, member, created.meetupId, { rrule: "FREQ=DAILY" }))).toBe(
      "validation_failed",
    );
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
