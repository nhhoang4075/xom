import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import {
  cancelMeetup,
  createMeetup,
  createSpace,
  listAttendance,
  listEndedMeetups,
  recordAttendance,
  setRsvp,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { meetupAttendance, meetups, spaceMembers, zones, zoneVisits } = schema;
const { deps, signUp, codeOf } = useServices("attendance");
const M = 60_000;

async function setup(options: { reserveZone?: boolean; visibility?: "members" | "invited" } = {}) {
  const owner = (await signUp("owner")).user.id;
  const { spaceId } = await createSpace(deps, owner, {
    name: "Xóm điểm danh",
    templateKey: "team_office",
    visibility: "private",
    description: "",
  });
  const spaceZones = await deps.db.select().from(zones).where(eq(zones.spaceId, spaceId));
  const zoneId = spaceZones.find((zone) => zone.zoneKey === "meeting-a")!.id;
  const otherZoneId = spaceZones.find((zone) => zone.id !== zoneId)!.id;
  const start = deps.clock.now().getTime() + 60 * M;
  const at = (minutes: number) => new Date(start + minutes * M);
  const { meetupId } = await createMeetup(deps, owner, spaceId, {
    title: "Họp",
    description: "",
    kind: "meeting",
    visibility: options.visibility ?? "members",
    zoneId,
    reserveZone: options.reserveZone ?? true,
    startsAt: at(0).toISOString(),
    endsAt: at(60).toISOString(),
    rrule: null,
    autoRhythm: null,
    createNotes: false,
    inviteeIds: [],
  });
  const join = async (label: string, answer?: "yes" | "maybe") => {
    const userId = (await signUp(label)).user.id;
    await deps.db.insert(spaceMembers).values({ spaceId, userId, role: "member" });
    if (answer) await setRsvp(deps, userId, meetupId, { answer });
    return userId;
  };
  const visit = async (
    userId: string,
    from: number,
    to: number,
    extra: { open?: boolean; zoneId?: string } = {},
  ) => {
    await deps.db.insert(zoneVisits).values({
      spaceId,
      zoneId: extra.zoneId ?? zoneId,
      userId,
      enteredAt: at(from),
      lastSeenAt: at(to),
      leftAt: extra.open ? null : at(to),
    });
  };
  const nowAt = (minutes: number) => ({ ...deps, clock: { now: () => at(minutes) } });
  const uncounted = async (minutes: number) =>
    (await listEndedMeetups(nowAt(minutes))).flatMap(({ uncounted: occurrence }) =>
      occurrence?.meetupId === meetupId ? [occurrence] : [],
    );
  const count = async (minutes = 61) => {
    let written = 0;
    for (const occurrence of await uncounted(minutes))
      written += await recordAttendance(nowAt(minutes), occurrence);
    return written;
  };
  const items = async () => (await listAttendance(deps, owner, meetupId)).items;
  return { owner, meetupId, otherZoneId, at, join, visit, nowAt, uncounted, count, items };
}

describe("meetup attendance (F-CAL-06)", () => {
  test("records who attended and who was on time", async () => {
    const s = await setup();
    const early = await s.join("early", "yes");
    const late = await s.join("late", "yes");
    const maybe = await s.join("maybe", "maybe");
    const brief = await s.join("brief", "yes");
    const elsewhere = await s.join("elsewhere", "yes");
    await s.visit(early, -10, 60);
    await s.visit(late, 5.1, 15.1);
    await s.visit(maybe, 6, 20);
    await s.visit(maybe, 30, 40);
    await s.visit(brief, 0, 9.9);
    await s.visit(elsewhere, 0, 60, { zoneId: s.otherZoneId });

    expect(await s.count()).toBe(3);
    const items = await s.items();
    expect(items.map(({ user, ...item }) => ({ userId: user.userId, ...item }))).toEqual([
      { userId: early, firstSeenAt: s.at(-10).toISOString(), minutes: 60, onTime: true },
      { userId: late, firstSeenAt: s.at(5.1).toISOString(), minutes: 10, onTime: false },
      { userId: maybe, firstSeenAt: s.at(6).toISOString(), minutes: 24, onTime: false },
    ]);
  });

  test("is counted once, one minute after the end, and never rewritten", async () => {
    const s = await setup();
    const a = await s.join("a", "yes");
    const b = await s.join("b", "yes");
    await s.visit(a, 0, 60);
    expect(await s.uncounted(60.9)).toEqual([]);
    const [occurrence] = await s.uncounted(61);
    expect(await recordAttendance(s.nowAt(61), occurrence!)).toBe(1);
    expect(await recordAttendance(s.nowAt(61), occurrence!)).toBe(0);
    await s.visit(b, 0, 60);
    expect(await s.uncounted(62)).toEqual([]);
    expect((await s.items()).map((item) => item.user.userId)).toEqual([a]);
  });

  test("an open visit counts up to when the person was last seen", async () => {
    const s = await setup();
    const stayed = await s.join("stayed", "yes");
    const lost = await s.join("lost", "yes");
    await s.visit(stayed, 0, 60.5, { open: true });
    await s.visit(lost, 0, 9, { open: true });
    await s.count();
    expect(await s.items()).toMatchObject([{ user: { userId: stayed }, minutes: 60 }]);
  });

  test("an event without a zone reservation is not counted", async () => {
    const s = await setup({ reserveZone: false });
    await s.visit(await s.join("a", "yes"), 0, 60);
    expect(await s.uncounted(61)).toEqual([]);
    expect(await s.items()).toEqual([]);
  });

  test("a cancelled event is not counted, one cancelled after its end is", async () => {
    const s = await setup();
    await s.visit(await s.join("a", "yes"), 0, 60);
    await cancelMeetup(s.nowAt(30), s.owner, s.meetupId);
    expect(await s.uncounted(61)).toEqual([]);
    await deps.db
      .update(meetups)
      .set({ cancelledAt: s.at(60) })
      .where(eq(meetups.id, s.meetupId));
    expect(await s.uncounted(61)).toHaveLength(1);
  });

  test("events that ended a week ago are left alone", async () => {
    const s = await setup();
    expect(await s.uncounted(60 + 7 * 24 * 60 - 1)).toHaveLength(1);
    expect(await s.uncounted(60 + 7 * 24 * 60)).toEqual([]);
  });

  test("only people who can view the event read the list", async () => {
    const s = await setup({ visibility: "invited" });
    const member = await s.join("member");
    const stranger = (await signUp("stranger")).user.id;
    expect(await codeOf(listAttendance(deps, member, s.meetupId))).toBe("not_found");
    expect(await codeOf(listAttendance(deps, stranger, s.meetupId))).toBe("not_found");
    expect(await s.items()).toEqual([]);
  });

  test("rows are keyed by the start of the occurrence", async () => {
    const s = await setup();
    await s.visit(await s.join("a", "yes"), 0, 60);
    await s.count();
    const [row] = await deps.db
      .select()
      .from(meetupAttendance)
      .where(eq(meetupAttendance.meetupId, s.meetupId));
    expect(row).toMatchObject({ occurrenceStartsAt: s.at(0), presentSeconds: 3600 });
  });
});

describe("attendance of a repeating event", () => {
  test("every occurrence is counted and listed on its own", async () => {
    const { owner, meetupId, join, visit, nowAt, count } = await setup();
    const userId = await join("repeat", "yes");
    await deps.db.update(meetups).set({ rrule: "FREQ=DAILY;COUNT=3" }).where(eq(meetups.id, meetupId));
    const day = 24 * 60;
    await visit(userId, 0, 30);
    await visit(userId, day, day + 30);
    expect(await count(61)).toBe(1);
    expect(await count(day + 61)).toBe(1);
    const { items } = await listAttendance(nowAt(day + 61), owner, meetupId);
    expect(items.map((item) => item.minutes)).toEqual([30]);
    expect(await codeOf(listAttendance(nowAt(day + 61), owner, meetupId, "1999-01-01"))).toBe("not_found");
    const rows = await deps.db.select().from(meetupAttendance).where(eq(meetupAttendance.meetupId, meetupId));
    expect(rows).toHaveLength(2);
  });
});
