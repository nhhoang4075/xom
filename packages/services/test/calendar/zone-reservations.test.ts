import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import {
  cancelMeetup,
  createMeetup,
  createSpace,
  loadZoneReservations,
  setRsvp,
  updateMeetup,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { spaceMembers, zones } = schema;
const { deps, signUp } = useServices("zone_reservations");
const HOUR_MS = 60 * 60 * 1000;

async function setup() {
  const owner = (await signUp("owner")).user.id;
  const { spaceId } = await createSpace(deps, owner, {
    name: "Xóm lịch",
    templateKey: "team_office",
    visibility: "private",
    description: "",
  });
  const zoneRows = await deps.db.select().from(zones).where(eq(zones.spaceId, spaceId));
  const zoneId = zoneRows.find((z) => z.zoneKey === "meeting-a")?.id;
  if (!zoneId) throw new Error("meeting-a zone missing");
  const join = async (label: string) => {
    const userId = (await signUp(label)).user.id;
    await deps.db.insert(spaceMembers).values({ spaceId, userId, role: "member" });
    return userId;
  };
  const base = deps.clock.now().getTime();
  const create = (
    hostId: string,
    startHour: number,
    overrides: Partial<Parameters<typeof createMeetup>[3]> = {},
  ) =>
    createMeetup(deps, hostId, spaceId, {
      title: "Workshop Git",
      description: "",
      kind: "meeting",
      visibility: "members",
      zoneId,
      reserveZone: true,
      startsAt: new Date(base + startHour * HOUR_MS).toISOString(),
      endsAt: new Date(base + (startHour + 1) * HOUR_MS).toISOString(),
      rrule: null,
      autoRhythm: null,
      createNotes: false,
      inviteeIds: [],
      ...overrides,
    });
  return { spaceId, zoneId, join, create, base };
}

describe("loadZoneReservations", () => {
  test("lists reserved events that are not cancelled and not over, soonest first", async () => {
    const s = await setup();
    const host = await s.join("host");
    const later = await s.create(host, 5);
    const sooner = await s.create(host, 1);
    await s.create(host, 1, { reserveZone: false });
    const cancelled = await s.create(host, 3);
    await cancelMeetup(deps, host, cancelled.meetupId);
    const elsewhere = await setup();
    await elsewhere.create(await elsewhere.join("other"), 1);

    const load = async (at: number) =>
      (await loadZoneReservations(deps, s.spaceId, new Date(at))).map((r) => r.meetup.meetupId);
    expect(await load(s.base)).toEqual([sooner.meetupId, later.meetupId]);
    expect(await load(s.base + 2 * HOUR_MS - 1)).toEqual([sooner.meetupId, later.meetupId]);
    expect(await load(s.base + 2 * HOUR_MS)).toEqual([later.meetupId]);

    const [first] = await loadZoneReservations(deps, s.spaceId, new Date(s.base));
    expect(first).toEqual({
      meetup: {
        meetupId: sooner.meetupId,
        title: "Workshop Git",
        zoneId: s.zoneId,
        hostId: host,
        startsAt: s.base + HOUR_MS,
        endsAt: s.base + 2 * HOUR_MS,
      },
      inviteOnly: false,
      allowedUserIds: new Set([host]),
    });
  });

  test("a private event allows its host and invitees, not someone dropped from the list", async () => {
    const s = await setup();
    const [host, stays, dropped] = [await s.join("host"), await s.join("stays"), await s.join("dropped")];
    const meetup = await s.create(host, 1, { visibility: "invited", inviteeIds: [stays, dropped] });
    const load = async () => (await loadZoneReservations(deps, s.spaceId, new Date(s.base)))[0];
    expect(await load()).toMatchObject({
      inviteOnly: true,
      allowedUserIds: new Set([host, stays, dropped]),
    });

    await setRsvp(deps, dropped, meetup.meetupId, { answer: "yes" });
    await updateMeetup(deps, host, meetup.meetupId, { inviteeIds: [stays] });
    expect((await load())?.allowedUserIds).toEqual(new Set([host, stays]));
  });

  test("answering a members event does not make someone an invitee", async () => {
    const s = await setup();
    const [host, guest] = [await s.join("host"), await s.join("guest")];
    const meetup = await s.create(host, 1);
    await setRsvp(deps, guest, meetup.meetupId, { answer: "yes" });
    const [reservation] = await loadZoneReservations(deps, s.spaceId, new Date(s.base));
    expect(reservation?.allowedUserIds).toEqual(new Set([host]));
  });
});
