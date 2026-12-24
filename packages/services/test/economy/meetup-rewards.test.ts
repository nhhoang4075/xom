import { describe, expect, test } from "bun:test";
import { FakeClock, MemoryEventBus, MemoryRewardCapStore } from "@xom/adapters";
import { DAY_MS, MINUTE_MS } from "@xom/core/rules";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq } from "drizzle-orm";
import { findUnbalancedWallets, listEndedMeetups, recordAttendance, rewardMeetup } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("economy_meetup_rewards");
const s = schema;
const START = Date.parse("2026-12-14T17:30:00Z");

async function room() {
  const clock = new FakeClock(new Date(START));
  const capStore = new MemoryRewardCapStore(clock);
  const engine = { ...deps, clock, capStore, eventBus: new MemoryEventBus() };
  const join = async (role: "member" | "guest" | null = "member") => {
    const userId = await makeUser(deps.db, "meetup");
    await deps.db
      .update(s.users)
      .set({ createdAt: new Date(START - 10 * DAY_MS) })
      .where(eq(s.users.id, userId));
    if (role) await deps.db.insert(s.spaceMembers).values({ spaceId, userId, role });
    return userId;
  };
  const owner = await makeUser(deps.db, "owner");
  const spaceId = await makeSpace(deps.db, owner);
  const zoneId = Bun.randomUUIDv7();
  await deps.db.insert(s.zones).values({ id: zoneId, spaceId, zoneKey: "room", name: "Phòng" });
  const host = await join();

  async function meetup(
    visits: { userId: string; from: number; to: number; answer?: "yes" | "maybe" | "no" }[],
    { startsAt = START, reserveZone = true } = {},
  ) {
    const meetupId = Bun.randomUUIDv7();
    const endsAt = startsAt + 60 * MINUTE_MS;
    const at = (minutes: number) => new Date(startsAt + minutes * MINUTE_MS);
    await deps.db.insert(s.meetups).values({
      id: meetupId,
      spaceId,
      zoneId,
      hostId: host,
      title: "Họp",
      startsAt: at(0),
      endsAt: at(60),
      reserveZone,
    });
    for (const { userId, from, to, answer } of visits) {
      await deps.db
        .insert(s.zoneVisits)
        .values({ spaceId, zoneId, userId, enteredAt: at(from), lastSeenAt: at(to), leftAt: at(to) });
      if (answer) await deps.db.insert(s.meetupRsvps).values({ meetupId, userId, answer });
    }
    clock.set(at(61));
    const ended = (await listEndedMeetups(engine)).find((row) => row.meetupId === meetupId);
    if (ended?.uncounted) await recordAttendance(engine, ended.uncounted);
    const event: Extract<BusEvent, { type: "meetup.ended" }> = {
      busEventId: Bun.randomUUIDv7(),
      type: "meetup.ended",
      v: 1,
      t: clock.now().getTime(),
      spaceId,
      data: { meetupId, hostId: host, zoneId, startsAt, endsAt },
    };
    return { meetupId, event };
  }
  const xpOf = async (userId: string) => {
    const [wallet] = await deps.db
      .select()
      .from(s.wallets)
      .where(and(eq(s.wallets.userId, userId), eq(s.wallets.currency, "xp")));
    return wallet?.balance ?? 0;
  };
  const crowd = async (size: number) =>
    Promise.all(Array.from({ length: size }, async () => ({ userId: await join(), from: 10, to: 60 })));
  return { engine, clock, spaceId, host, join, meetup, xpOf, crowd };
}

describe("meetup rewards (spec/02 §3.1, §4.4)", () => {
  test("pays 5 Xu for coming on time, whatever the time stayed", async () => {
    const r = await room();
    const [early, last, tooEarly, late, maybe] = await Promise.all(Array.from({ length: 5 }, () => r.join()));
    const { event } = await r.meetup([
      { userId: early!, from: -10, to: 1, answer: "yes" },
      { userId: last!, from: 5, to: 60, answer: "yes" },
      { userId: tooEarly!, from: -10.1, to: 60, answer: "yes" },
      { userId: late!, from: 5.1, to: 60, answer: "yes" },
      { userId: maybe!, from: 0, to: 60, answer: "maybe" },
    ]);
    await rewardMeetup(r.engine, event);
    expect(await Promise.all([early, last, tooEarly, late, maybe].map((id) => r.xpOf(id!)))).toEqual([
      5, 5, 0, 0, 0,
    ]);
  });

  test("pays the host 30 Xu for 5 other attendees, split with the fund, once", async () => {
    const r = await room();
    const four = await r.crowd(4);
    const hostVisit = { userId: r.host, from: 10, to: 60 };
    await rewardMeetup(r.engine, (await r.meetup([...four, hostVisit])).event);
    expect(await r.xpOf(r.host)).toBe(0);

    const { meetupId, event } = await r.meetup(await r.crowd(5), { startsAt: START + 120 * MINUTE_MS });
    await rewardMeetup(r.engine, event);
    await rewardMeetup(r.engine, { ...event, busEventId: Bun.randomUUIDv7() });
    const entries = await deps.db.select().from(s.ledgerEntries).where(eq(s.ledgerEntries.refId, meetupId));
    const key = `meetup_hosted:${meetupId}:2026-12-15:${r.host}`;
    expect(entries.map(({ idempotencyKey, delta }) => [idempotencyKey, delta] as const).toSorted()).toEqual([
      [`${key}:fund`, 6],
      [`${key}:user`, 24],
      [`${key}:xp`, 30],
    ]);
    expect(entries.every(({ refKind }) => refKind === "meetup")).toBe(true);
    expect(await findUnbalancedWallets(deps)).toEqual([]);
  });

  test("stops at 3 on-time rewards a day and 2 host rewards a week", async () => {
    const r = await room();
    const punctual = await r.join();
    const crowd = await r.crowd(4);
    const hold = async (startsAt: number) => {
      const visits = [...crowd, { userId: punctual, from: 0, to: 60, answer: "yes" as const }];
      await rewardMeetup(r.engine, (await r.meetup(visits, { startsAt })).event);
      return [await r.xpOf(punctual), await r.xpOf(r.host)];
    };
    const monday = Date.parse("2026-12-14T01:00:00Z");
    const hour = 60 * MINUTE_MS;
    expect(await hold(monday)).toEqual([5, 30]);
    expect(await hold(monday + 2 * hour)).toEqual([10, 60]);
    expect(await hold(monday + 4 * hour)).toEqual([15, 60]);
    expect(await hold(monday + 6 * hour)).toEqual([15, 60]);
    expect(await hold(monday + 6 * DAY_MS)).toEqual([20, 60]);
    expect(await hold(monday + 7 * DAY_MS)).toEqual([25, 90]);
  });

  test("a retry after a failure pays the people left out", async () => {
    const r = await room();
    const punctual = (await r.crowd(5)).map((visit) => ({ ...visit, from: 0, answer: "yes" as const }));
    const { event } = await r.meetup(punctual);
    let publishes = 0;
    const eventBus = {
      publish: async () => {
        if (++publishes === 5) throw new Error("bus down");
      },
      subscribe: r.engine.eventBus.subscribe.bind(r.engine.eventBus),
    };
    await expect(rewardMeetup({ ...r.engine, eventBus }, event)).rejects.toThrow("bus down");
    expect(await r.xpOf(r.host)).toBe(0);
    await rewardMeetup(r.engine, event);
    expect(await Promise.all([...punctual.map(({ userId }) => userId), r.host].map(r.xpOf))).toEqual([
      5, 5, 5, 5, 5, 30,
    ]);
  });

  test("an event without a zone reservation pays nobody", async () => {
    const r = await room();
    const visits = (await r.crowd(5)).map((visit) => ({ ...visit, from: 0, answer: "yes" as const }));
    await rewardMeetup(r.engine, (await r.meetup(visits, { reserveZone: false })).event);
    expect(await Promise.all([visits[0]!.userId, r.host].map(r.xpOf))).toEqual([0, 0]);
  });

  test("an event moved after it was published pays nobody for the old time", async () => {
    const r = await room();
    const userId = await r.join();
    const { meetupId, event } = await r.meetup([{ userId, from: 0, to: 60, answer: "yes" }]);
    await deps.db
      .update(s.meetups)
      .set({ endsAt: new Date(event.data.endsAt + DAY_MS) })
      .where(eq(s.meetups.id, meetupId));
    await rewardMeetup(r.engine, event);
    expect(await r.xpOf(userId)).toBe(0);
  });

  test("guests and people who left the xóm earn nothing", async () => {
    const r = await room();
    const ids = [await r.join("guest"), await r.join(null)];
    const { event } = await r.meetup(
      ids.map((userId) => ({ userId, from: 0, to: 60, answer: "yes" as const })),
    );
    await rewardMeetup(r.engine, event);
    expect(await Promise.all(ids.map(r.xpOf))).toEqual([0, 0]);
  });

  test("no reward is admitted 5 days after the end", async () => {
    const r = await room();
    const userId = await r.join();
    const { event } = await r.meetup([{ userId, from: 0, to: 60, answer: "yes" }]);
    r.clock.set(new Date(event.data.endsAt + 5 * DAY_MS));
    await rewardMeetup(r.engine, event);
    expect(await r.xpOf(userId)).toBe(0);
  });
});
