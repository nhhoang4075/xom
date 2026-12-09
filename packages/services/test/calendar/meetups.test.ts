import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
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

const { spaceMembers, zoneAccess, zones } = schema;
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
    expect(await codeOf(getMeetup(deps, member2, privateMeetup.meetupId))).toBe("forbidden");
    expect((await getMeetup(deps, guest, privateMeetup.meetupId)).meetupId).toBe(privateMeetup.meetupId);

    expect(await codeOf(updateMeetup(deps, member2, privateMeetup.meetupId, { title: "Sửa lén" }))).toBe(
      "forbidden",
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

    await deps.db.update(zones).set({ privacy: "private" }).where(eq(zones.id, s.zoneId));
    const later = windowFrom(5, HOUR_MS);
    expect(
      await codeOf(
        createMeetup(deps, member2, s.spaceId, {
          title: "Không có quyền phòng",
          description: "",
          kind: "work",
          visibility: "members",
          zoneId: s.zoneId,
          reserveZone: true,
          ...later,
          rrule: null,
          autoRhythm: null,
          createNotes: false,
          inviteeIds: [],
        }),
      ),
    ).toBe("forbidden");

    await deps.db.insert(zoneAccess).values({ zoneId: s.zoneId, userId: member2 });
    const allowed = await createMeetup(deps, member2, s.spaceId, {
      title: "Có quyền phòng",
      description: "",
      kind: "work",
      visibility: "members",
      zoneId: s.zoneId,
      reserveZone: true,
      ...later,
      rrule: null,
      autoRhythm: null,
      createNotes: false,
      inviteeIds: [],
    });
    expect(allowed.reserveZone).toBe(true);
  });
});
