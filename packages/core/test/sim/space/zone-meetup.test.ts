import { describe, expect, test } from "bun:test";
import {
  type SimResult,
  SpaceSim,
  TEST_MAP_DATA,
  TEST_ZONE_MEETING,
  TILE_PX,
  type ZoneReservation,
} from "#src/sim/index.ts";

const look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};

const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [HOST, GUEST_LIST, OTHER, BOSS, ADMIN] = [uid(1), uid(2), uid(3), uid(4), uid(5)];
const T0 = 1_700_000_000_000;
const HOUR = 3_600_000;

function makeSim() {
  let ids = 0;
  return new SpaceSim({
    spaceId: uid(900),
    map: TEST_MAP_DATA,
    newId: () => `0198c000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
    random: () => 0.5,
  });
}

function reservation(inviteOnly: boolean, title = "Workshop Git"): ZoneReservation {
  return {
    meetup: {
      meetupId: uid(700),
      title,
      zoneId: TEST_ZONE_MEETING,
      hostId: HOST,
      startsAt: T0 + 1_000,
      endsAt: T0 + HOUR,
    },
    inviteOnly,
    allowedUserIds: new Set([HOST, GUEST_LIST]),
  };
}

function joinInMeeting(
  sim: SpaceSim,
  userId: string,
  now: number,
  role: "owner" | "admin" | "member" | "guest" = "member",
) {
  const zone = TEST_MAP_DATA.zones.find((z) => z.zoneId === TEST_ZONE_MEETING);
  if (!zone) throw new Error("meeting zone missing");
  return sim.join(
    {
      userId,
      handle: `u_${userId.slice(-4)}`,
      displayName: userId.slice(-4),
      look,
      role,
      savedPosition: {
        x: (zone.rect.tx + 2.5 + sim.occupantsOf(TEST_ZONE_MEETING).length) * TILE_PX,
        y: (zone.rect.ty + 2.5) * TILE_PX,
      },
    },
    now,
  );
}

const messages = (result: { out: { message: { type: string } }[] }) => result.out.map((o) => o.message.type);
const activeId = (sim: SpaceSim) =>
  sim.snapshot(HOST, T0).zones.find((z) => z.zoneId === TEST_ZONE_MEETING)?.activeMeetupId;
const zoneOf = (sim: SpaceSim, userId: string) => sim.avatarOf(userId)?.zoneId ?? null;
const activityOf = (sim: SpaceSim, userId: string) => sim.avatarOf(userId)?.presence.activity ?? null;

describe("zone reservations (F-CAL-05)", () => {
  test("a reservation starts and ends on the clock and shows in the zone state", () => {
    const sim = makeSim();
    joinInMeeting(sim, HOST, T0);
    sim.tick(T0);
    expect(messages(sim.setReservations([reservation(false)], T0))).toEqual([]);
    expect(activeId(sim)).toBeNull();

    expect(messages(sim.tick(T0 + 1_000))).toContain("meetup:started");
    expect(activeId(sim)).toBe(uid(700));
    expect(sim.zoneState(TEST_ZONE_MEETING)?.name).toBe(
      TEST_MAP_DATA.zones.find((z) => z.zoneId === TEST_ZONE_MEETING)?.name as string,
    );
    expect(messages(sim.tick(T0 + 2_000))).not.toContain("meetup:started");

    expect(messages(sim.tick(T0 + HOUR))).toContain("meetup:ended");
    expect(activeId(sim)).toBeNull();
  });

  test("editing a live event announces it again and cancelling ends it", () => {
    const sim = makeSim();
    joinInMeeting(sim, OTHER, T0);
    sim.setReservations([reservation(false)], T0 + 2_000);
    expect(messages(sim.setReservations([reservation(false, "Đổi tên")], T0 + 3_000))).toEqual([
      "meetup:started",
    ]);
    expect(messages(sim.setReservations([], T0 + 4_000))).toEqual(["meetup:ended"]);
  });

  test("a saved position inside a live private event is not restored for others", () => {
    const sim = makeSim();
    sim.setReservations([reservation(true)], T0 + 2_000);
    joinInMeeting(sim, OTHER, T0 + 2_000);
    const avatar = sim.avatarOf(OTHER);
    expect(
      avatar && sim.map.zoneIdAt(Math.floor(avatar.x / TILE_PX), Math.floor((avatar.y - 1) / TILE_PX)),
    ).toBeNull();
  });

  test("only the host, invitees and owners enter a private event's zone", () => {
    const sim = makeSim();
    const now = T0 + 2_000;
    sim.setReservations([reservation(true)], now);
    for (const userId of [HOST, GUEST_LIST, OTHER]) joinInMeeting(sim, userId, now);
    joinInMeeting(sim, BOSS, now, "owner");
    sim.tick(now + 100);
    expect(zoneOf(sim, HOST)).toBe(TEST_ZONE_MEETING);
    expect(zoneOf(sim, GUEST_LIST)).toBe(TEST_ZONE_MEETING);
    expect(zoneOf(sim, BOSS)).toBe(TEST_ZONE_MEETING);
    expect(zoneOf(sim, OTHER)).toBeNull();
    expect(sim.canEnterZone(OTHER, TEST_ZONE_MEETING, now)).toEqual({ allow: false, reason: "reserved" });
  });

  test("a members event blocks nobody and nobody is moved out when a private one starts", () => {
    const open = makeSim();
    open.setReservations([reservation(false)], T0 + 2_000);
    joinInMeeting(open, OTHER, T0 + 2_000);
    open.tick(T0 + 2_100);
    expect(zoneOf(open, OTHER)).toBe(TEST_ZONE_MEETING);

    const early = makeSim();
    early.setReservations([reservation(true)], T0);
    joinInMeeting(early, OTHER, T0);
    early.tick(T0 + 100);
    early.tick(T0 + 2_000);
    expect(zoneOf(early, OTHER)).toBe(TEST_ZONE_MEETING);
  });

  test("people in the hosting zone show in_meetup while it is live", () => {
    const sim = makeSim();
    sim.setReservations([reservation(false)], T0);
    joinInMeeting(sim, OTHER, T0);
    sim.tick(T0 + 100);
    expect(activityOf(sim, OTHER)).toBeNull();
    expect(messages(sim.tick(T0 + 1_100))).toContain("presence:changed");
    expect(activityOf(sim, OTHER)).toBe("in_meetup");
    sim.tick(T0 + HOUR);
    expect(activityOf(sim, OTHER)).toBeNull();
  });
});

const NOW = T0 + 2_000;
const FULL = { title: "Workshop Git", hostId: HOST };
const HIDDEN = {
  meetupId: uid(700),
  title: null,
  zoneId: TEST_ZONE_MEETING,
  hostId: null,
  startsAt: T0 + 1_000,
  endsAt: T0 + HOUR,
};

function started(result: SimResult) {
  const seen: Record<string, string | null> = {};
  for (const { to, message } of result.out) {
    if (message.type !== "meetup:started") continue;
    if (to.kind !== "users") throw new Error("meetup:started must name its receivers");
    for (const userId of to.userIds) seen[userId] = message.meetup.title;
  }
  return seen;
}

const contextMeetup = (result: SimResult, userId: string) => {
  for (const { message } of result.out)
    if (message.type === "zone:entered" && message.userId === userId && message.context)
      return message.context.activeMeetup;
  return undefined;
};

describe("who sees a live private event (spec/02 meetup.view)", () => {
  function fullHouse() {
    const sim = makeSim();
    for (const userId of [HOST, GUEST_LIST, OTHER]) joinInMeeting(sim, userId, T0);
    joinInMeeting(sim, BOSS, T0, "owner");
    joinInMeeting(sim, ADMIN, T0, "admin");
    return sim;
  }

  test("the start names it only for the host, invitees, owner and admin", () => {
    const sim = fullHouse();
    const result = sim.setReservations([reservation(true)], NOW);
    expect(started(result)).toEqual({
      [HOST]: "Workshop Git",
      [GUEST_LIST]: "Workshop Git",
      [BOSS]: "Workshop Git",
      [ADMIN]: "Workshop Git",
      [OTHER]: null,
    });
    const hidden = result.out.find((o) => o.to.kind === "users" && o.to.userIds.includes(OTHER));
    expect(hidden?.message).toEqual({ type: "meetup:started", meetup: HIDDEN, t: NOW });
  });

  test("a members event is named for everyone", () => {
    const sim = fullHouse();
    expect(started(sim.setReservations([reservation(false)], NOW))[OTHER]).toBe("Workshop Git");
  });

  test("first and resumed snapshots follow the receiver", () => {
    const sim = makeSim();
    sim.setReservations([reservation(true)], NOW);
    for (const userId of [OTHER, GUEST_LIST]) joinInMeeting(sim, userId, NOW);
    expect(sim.snapshot(OTHER, NOW).activeMeetups).toEqual([HIDDEN]);
    expect(sim.snapshot(GUEST_LIST, NOW).activeMeetups).toMatchObject([FULL]);

    sim.disconnect(OTHER, NOW);
    const resumed = joinInMeeting(sim, OTHER, NOW + 1_000);
    expect(resumed.out[0]?.message).toMatchObject({
      type: "space:snapshot",
      self: { resumed: true },
      activeMeetups: [HIDDEN],
    });
  });

  test("the zone context names it for an invitee entering", () => {
    const sim = makeSim();
    sim.setReservations([reservation(true)], NOW);
    expect(contextMeetup(joinInMeeting(sim, GUEST_LIST, NOW), GUEST_LIST)).toMatchObject(FULL);
  });

  test("editing the invitee list tells only the people whose view changed", () => {
    const sim = fullHouse();
    sim.setReservations([reservation(true)], NOW);
    const swapped = { ...reservation(true), allowedUserIds: new Set([HOST, OTHER]) };
    expect(started(sim.setReservations([swapped], NOW + 1_000))).toEqual({
      [GUEST_LIST]: null,
      [OTHER]: "Workshop Git",
    });
  });

  test("a rename does not reach people who may not view the event", () => {
    const sim = fullHouse();
    sim.setReservations([reservation(true)], NOW);
    const seen = started(sim.setReservations([reservation(true, "Đổi tên")], NOW + 1_000));
    expect(seen[GUEST_LIST]).toBe("Đổi tên");
    expect(OTHER in seen).toBe(false);
  });

  test("changing the visibility updates people outside the list", () => {
    const sim = fullHouse();
    sim.setReservations([reservation(false)], NOW);
    expect(started(sim.setReservations([reservation(true)], NOW + 1_000))).toEqual({ [OTHER]: null });
    expect(started(sim.setReservations([reservation(false)], NOW + 2_000))).toEqual({
      [OTHER]: "Workshop Git",
    });
  });

  test("a role change sends the new view to that person only", () => {
    const sim = fullHouse();
    sim.setReservations([reservation(true)], NOW);
    expect(started(sim.setRole(OTHER, "admin", NOW))).toEqual({ [OTHER]: "Workshop Git" });
    expect(started(sim.setRole(OTHER, "member", NOW))).toEqual({ [OTHER]: null });
    expect(sim.setRole(GUEST_LIST, "guest", NOW).out.map((o) => o.message.type)).not.toContain(
      "meetup:started",
    );
  });
});
